import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { formatFcfa } from '../bookings/booking-messages.js';
import { commissionOf } from '../bookings/booking-rules.js';
import type { Prisma, Transfer } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  activeAccount,
  type Beneficiary,
  beneficiaryHolders,
  beneficiaryOf,
  lockBeneficiary,
  payoutsLink,
} from './beneficiary.js';
import { maskedPhone } from './payment-labels.js';
import { payoutAmounts, splitAmount } from './payment-rules.js';
import { transferFailureMessage, TransfersService } from './transfers.service.js';

export interface NewPayout {
  booking: {
    id: string;
    reference: string;
    ownerUserId: string | null;
    agencyId: string | null;
  };
  reason: 'DEPARTURE' | 'LATE_CANCELLATION' | 'DEPOSIT_RETENTION';
  grossAmount: number;
  commissionAmount: number;
}

const toPayoutDto = (
  transfer: Transfer & {
    booking: { reference: string; vehicle: { make: string; model: string } };
  },
) => ({
  id: transfer.id,
  bookingId: transfer.bookingId,
  bookingReference: transfer.booking.reference,
  vehicle: `${transfer.booking.vehicle.make} ${transfer.booking.vehicle.model}`,
  reason: transfer.reason as NewPayout['reason'],
  status: transfer.status,
  amount: transfer.amount,
  grossAmount: transfer.grossAmount,
  commissionAmount: transfer.commissionAmount,
  withheldAmount: transfer.withheldAmount,
  feeAmount: transfer.feesPaidBy === 'BENEFICIARY' ? transfer.feeAmount : 0,
  part: transfer.part,
  network: transfer.network,
  phone: maskedPhone(transfer.phone),
  holdUntil: transfer.holdUntil,
  waitingFor: transfer.waitingFor,
  failure:
    transfer.status === 'ACTION_REQUIRED' ? transferFailureMessage(transfer.failureReason) : null,
  createdAt: transfer.createdAt,
  completedAt: transfer.completedAt,
});

// Versements au propriétaire ou à l'agence (CU-PAI-03).
@Injectable()
export class PayoutsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transfers: TransfersService,
    private readonly notifications: NotificationsService,
  ) {}

  // Départ confirmé des deux côtés (déclenché en phase 7 par l'état des lieux de départ).
  departurePayout(
    tx: Prisma.TransactionClient,
    booking: NewPayout['booking'] & { totalAmount: number; commissionRateBps: number },
  ) {
    return this.createPayout(tx, {
      booking,
      reason: 'DEPARTURE',
      grossAmount: booking.totalAmount,
      commissionAmount: commissionOf(booking.totalAmount, booking.commissionRateBps),
    });
  }

  // Créé dans la transaction de l'événement qui le justifie, une seule fois par réservation et par
  // raison. La dette du bénéficiaire est retenue, sans jamais produire de versement négatif ; la
  // commission est inscrite au journal. Sans compte de versement, il attend et le titulaire est prévenu.
  async createPayout(tx: Prisma.TransactionClient, payout: NewPayout) {
    const settings = this.transfers.settings;
    const beneficiary = beneficiaryOf(payout.booking);
    await lockBeneficiary(tx, beneficiary);
    const debtAmount = await this.debtOf(tx, beneficiary);
    const amounts = payoutAmounts(
      {
        grossAmount: payout.grossAmount,
        commissionAmount: payout.commissionAmount,
        debtAmount,
      },
      settings,
    );
    const account = await activeAccount(tx, beneficiary);
    const now = new Date();
    const waiting = !account && amounts.amount > 0;
    const holdUntil = account && account.usableFrom > now ? account.usableFrom : null;

    // Découpé au-dessus du plafond : la commission, la retenue et les frais sont portés par la
    // première part, les suivantes ne portent que leur montant.
    const parts = splitAmount(amounts.amount, settings.payoutMaxAmount);
    const ids: string[] = [];
    for (const [index, amount] of parts.entries()) {
      const first = index === 0;
      const feeAmount = first ? amounts.feeAmount : 0;
      const commissionAmount = first ? amounts.commissionAmount : 0;
      const withheldAmount = first ? amounts.withheldAmount : 0;
      const transfer = await tx.transfer.create({
        data: {
          dedupeKey: `payout:${payout.reason.toLowerCase()}:${payout.booking.id}:${index + 1}`,
          kind: 'PAYOUT',
          reason: payout.reason,
          status: waiting ? 'WAITING' : 'READY',
          waitingFor: waiting ? 'PAYOUT_ACCOUNT' : null,
          bookingId: payout.booking.id,
          ...beneficiary,
          payoutAccountId: amount > 0 ? (account?.id ?? null) : null,
          network: amount > 0 ? (account?.network ?? null) : null,
          phone: amount > 0 ? (account?.phone ?? null) : null,
          amount,
          grossAmount:
            amount +
            commissionAmount +
            withheldAmount +
            (amounts.feesPaidBy === 'BENEFICIARY' ? feeAmount : 0),
          commissionAmount,
          withheldAmount,
          feeAmount,
          feeRateBps: amounts.feeRateBps,
          feesPaidBy: amounts.feesPaidBy,
          part: index + 1,
          holdUntil: amount > 0 ? holdUntil : null,
          provider: this.transfers.providerName,
          idempotencyKey: randomUUID(),
        },
        select: { id: true },
      });
      ids.push(transfer.id);
    }
    if (amounts.commissionAmount > 0) {
      await tx.ledgerEntry.create({
        data: {
          type: 'COMMISSION',
          amount: amounts.commissionAmount,
          bookingId: payout.booking.id,
          transferId: ids[0],
          ...beneficiary,
        },
      });
    }
    if (amounts.withheldAmount > 0) {
      await tx.ledgerEntry.create({
        data: {
          type: 'DEBT_SETTLED',
          amount: amounts.withheldAmount,
          bookingId: payout.booking.id,
          transferId: ids[0],
          ...beneficiary,
          note: 'Dette retenue sur le versement',
        },
      });
    }

    const notificationIds: string[] = [];
    if (waiting) {
      for (const userId of await beneficiaryHolders(tx, beneficiary)) {
        const notification = await this.notifications.record(
          {
            userId,
            type: 'PAYOUT_ACTION_REQUIRED',
            title: 'En attente de votre compte de versement',
            body: `Un versement de ${formatFcfa(amounts.amount)} vous attend pour la réservation ${payout.booking.reference}. Ajoutez votre compte de versement Mobile Money pour le recevoir.`,
            link: payoutsLink(beneficiary),
          },
          tx,
        );
        notificationIds.push(notification.id);
      }
    }
    return { ids, notificationIds, amounts, holdUntil };
  }

  // Dette du bénéficiaire (décidée lors d'un litige, phase 9), moins ce qui a déjà été retenu.
  async debtOf(tx: Prisma.TransactionClient, beneficiary: Beneficiary): Promise<number> {
    const sums = await tx.ledgerEntry.groupBy({
      by: ['type'],
      where: { ...beneficiary, type: { in: ['DEBT', 'DEBT_SETTLED'] } },
      _sum: { amount: true },
    });
    const total = (type: string) => sums.find((row) => row.type === type)?._sum.amount ?? 0;
    return Math.max(total('DEBT') - total('DEBT_SETTLED'), 0);
  }

  // Nouveau compte de versement : les versements pas encore partis, en attente du compte ou à corriger
  // repartent vers lui, après le délai de sécurité s'il y en a un. Un versement dont l'envoi a pu
  // aboutir (pas de réponse de l'agrégateur) garde sa destination : sinon il pourrait partir deux fois.
  async retarget(
    tx: Prisma.TransactionClient,
    beneficiary: Beneficiary,
    account: { id: string; network: Transfer['network']; phone: string; usableFrom: Date },
  ): Promise<string[]> {
    const now = new Date();
    const blocked = await tx.transfer.findMany({
      where: {
        ...beneficiary,
        kind: 'PAYOUT',
        amount: { gt: 0 },
        OR: [
          { status: { in: ['WAITING', 'ACTION_REQUIRED'] } },
          {
            status: 'READY',
            OR: [{ failureReason: null }, { failureReason: { not: 'PROVIDER_UNAVAILABLE' } }],
          },
        ],
      },
      select: { id: true, status: true },
    });
    const ids: string[] = [];
    for (const transfer of blocked) {
      const { count } = await tx.transfer.updateMany({
        where: { id: transfer.id, status: transfer.status },
        data: {
          status: 'READY',
          payoutAccountId: account.id,
          network: account.network,
          phone: account.phone,
          holdUntil: account.usableFrom > now ? account.usableFrom : null,
          attempts: 0,
          waitingFor: null,
          failureReason: null,
          nextAttemptAt: null,
          providerReference: null,
          idempotencyKey: randomUUID(),
        },
      });
      if (count > 0) ids.push(transfer.id);
    }
    return ids;
  }

  async list(beneficiary: Beneficiary) {
    const [payouts, debt] = await Promise.all([
      this.prisma.transfer.findMany({
        where: { ...beneficiary, kind: 'PAYOUT' },
        orderBy: [{ createdAt: 'desc' }, { part: 'asc' }],
        take: 200,
        include: {
          booking: {
            select: { reference: true, vehicle: { select: { make: true, model: true } } },
          },
        },
      }),
      this.debtOf(this.prisma, beneficiary),
    ]);
    const sum = (statuses: Transfer['status'][]) =>
      payouts
        .filter((payout) => statuses.includes(payout.status))
        .reduce((total, payout) => total + payout.amount, 0);
    return {
      summary: {
        paidAmount: sum(['SUCCEEDED']),
        pendingAmount: sum(['WAITING', 'READY', 'SENT', 'ACTION_REQUIRED']),
        debtAmount: debt,
      },
      payouts: payouts.map(toPayoutDto),
    };
  }
}
