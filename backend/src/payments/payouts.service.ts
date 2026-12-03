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
  reason: 'DEPARTURE' | 'LATE_CANCELLATION' | 'DEPOSIT_RETENTION' | 'DISPUTE_PAYOUT';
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
    // Un litige du locataire (ou une retenue contestée) fait attendre les versements de la réservation.
    const held = amounts.amount > 0 && (await this.heldByDispute(tx, payout.booking.id));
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
          status: held || waiting ? 'WAITING' : 'READY',
          waitingFor: held ? 'DISPUTE' : waiting ? 'PAYOUT_ACCOUNT' : null,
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
    if (waiting && !held) {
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

  // Litige ouvert par le locataire, ou qui porte une retenue contestée (ADMINISTRATION.md).
  async heldByDispute(tx: Prisma.TransactionClient, bookingId: string): Promise<boolean> {
    const open = await tx.dispute.count({
      where: {
        bookingId,
        status: { in: ['OPEN', 'IN_REVIEW'] },
        OR: [{ openedBy: 'RENTER' }, { contestedAmount: { gt: 0 } }],
      },
    });
    return open > 0;
  }

  // Les versements de la réservation pas encore partis attendent la décision. Un versement en cours
  // d'envoi, ou dont l'envoi a pu aboutir sans réponse de l'agrégateur, n'est jamais retenu.
  async holdForDispute(tx: Prisma.TransactionClient, bookingId: string, now = new Date()) {
    const { count } = await tx.transfer.updateMany({
      where: {
        bookingId,
        kind: 'PAYOUT',
        amount: { gt: 0 },
        OR: [
          { status: 'WAITING', waitingFor: 'PAYOUT_ACCOUNT' },
          {
            status: 'READY',
            AND: [
              { OR: [{ failureReason: null }, { failureReason: { not: 'PROVIDER_UNAVAILABLE' } }] },
              { OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] },
            ],
          },
        ],
      },
      data: { status: 'WAITING', waitingFor: 'DISPUTE' },
    });
    return count;
  }

  heldPayouts(tx: Prisma.TransactionClient, bookingId: string) {
    return tx.transfer.findMany({
      where: { bookingId, kind: 'PAYOUT', status: 'WAITING', waitingFor: 'DISPUTE' },
      orderBy: [{ createdAt: 'desc' }, { part: 'desc' }],
    });
  }

  // Remboursement décidé lors d'un litige : retiré des versements retenus (comme une dette retenue).
  async reduceHeld(tx: Prisma.TransactionClient, bookingId: string, amount: number) {
    let remaining = amount;
    for (const transfer of await this.heldPayouts(tx, bookingId)) {
      if (remaining === 0) break;
      const taken = Math.min(remaining, transfer.amount);
      if (taken === 0) continue;
      await tx.transfer.update({
        where: { id: transfer.id },
        data: { amount: { decrement: taken }, withheldAmount: { increment: taken } },
      });
      remaining -= taken;
    }
    return amount - remaining;
  }

  // Fin du litige : les versements retenus repartent vers le compte en service (il a pu changer pendant
  // le litige, après le délai de sécurité s'il est récent), ou attendent qu'il soit ajouté.
  async releaseHeld(tx: Prisma.TransactionClient, bookingId: string) {
    const held = await this.heldPayouts(tx, bookingId);
    const released = {
      ids: [] as string[],
      notificationIds: [] as string[],
      holdUntil: null as Date | null,
    };
    if (held.length === 0) return released;
    const beneficiary = { ownerUserId: held[0].ownerUserId, agencyId: held[0].agencyId };
    const account = await activeAccount(tx, beneficiary);
    const now = new Date();
    if (account) {
      released.holdUntil = account.usableFrom > now ? account.usableFrom : null;
      await tx.transfer.updateMany({
        where: { id: { in: held.map(({ id }) => id) }, status: 'WAITING', waitingFor: 'DISPUTE' },
        data: {
          status: 'READY',
          waitingFor: null,
          nextAttemptAt: null,
          payoutAccountId: account.id,
          network: account.network,
          phone: account.phone,
          holdUntil: released.holdUntil,
        },
      });
      released.ids = held.map(({ id }) => id);
      return released;
    }
    await tx.transfer.updateMany({
      where: { id: { in: held.map(({ id }) => id) }, status: 'WAITING', waitingFor: 'DISPUTE' },
      data: { waitingFor: 'PAYOUT_ACCOUNT', payoutAccountId: null, network: null, phone: null },
    });
    const amount = held.reduce((total, transfer) => total + transfer.amount, 0);
    if (amount === 0) return released;
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: { reference: true },
    });
    for (const userId of await beneficiaryHolders(tx, beneficiary)) {
      const notification = await this.notifications.record(
        {
          userId,
          type: 'PAYOUT_ACTION_REQUIRED',
          title: 'En attente de votre compte de versement',
          body: `Un versement de ${formatFcfa(amount)} vous attend pour la réservation ${booking.reference}. Ajoutez votre compte de versement Mobile Money pour le recevoir.`,
          link: payoutsLink(beneficiary),
        },
        tx,
      );
      released.notificationIds.push(notification.id);
    }
    return released;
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
        // Un versement retenu par un litige attend la décision, quel que soit le compte.
        AND: [{ OR: [{ waitingFor: null }, { waitingFor: { not: 'DISPUTE' } }] }],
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
