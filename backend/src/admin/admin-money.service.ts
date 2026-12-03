import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { formatFcfa, period, shortName } from '../bookings/booking-messages.js';
import { departureOf } from '../bookings/booking-rules.js';
import type { MobileNetwork, Prisma, Transfer } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { activeAccount } from '../payments/beneficiary.js';
import { maskedPhone } from '../payments/payment-labels.js';
import { transferFailureMessage, TransfersService } from '../payments/transfers.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { localToday } from '../vehicles/rental-calendar.js';

// Attentes levées par l'opératrice : solde du canal ou réglage de l'agrégateur.
const WAITS = ['PLATFORM_BALANCE', 'PROVIDER_SETUP'] as const;

const people = { select: { firstName: true, lastName: true } } as const;
const transferInclude = {
  booking: { select: { reference: true } },
  renter: people,
  ownerUser: people,
  agency: { select: { name: true } },
} satisfies Prisma.TransferInclude;
type TransferRow = Prisma.TransferGetPayload<{ include: typeof transferInclude }>;

const recipientOf = (transfer: TransferRow) =>
  transfer.agency?.name ??
  (transfer.ownerUser
    ? shortName(transfer.ownerUser)
    : transfer.renter
      ? shortName(transfer.renter)
      : '—');

// Versements et paiements à traiter (CU-ADM-03). L'opératrice ne choisit ni le montant ni la
// destination : elle relance ce que le serveur a calculé, ou rembourse en totalité un paiement mis de
// côté.
@Injectable()
export class AdminMoneyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transfers: TransfersService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async overview(now = new Date()) {
    const dayStart = departureOf(localToday(now));
    const [paid, queued, failed, actionRequired, waiting, setAside, debts] = await Promise.all([
      this.prisma.transfer.aggregate({
        where: { status: 'SUCCEEDED', completedAt: { gte: dayStart } },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.transfer.count({ where: { status: { in: ['READY', 'SENT'] } } }),
      this.prisma.transfer.count({ where: { status: 'ACTION_REQUIRED' } }),
      this.prisma.transfer.findMany({
        where: { status: 'ACTION_REQUIRED' },
        orderBy: { updatedAt: 'asc' },
        include: transferInclude,
      }),
      this.prisma.transfer.findMany({
        where: { status: 'READY', waitingFor: { in: [...WAITS] } },
        orderBy: { createdAt: 'asc' },
        include: transferInclude,
      }),
      this.prisma.payment.findMany({
        where: { status: 'SET_ASIDE' },
        orderBy: { completedAt: 'asc' },
        include: {
          booking: { select: { id: true, reference: true } },
          renter: people,
          transfers: { where: { reason: 'SET_ASIDE_REFUND' }, select: { status: true } },
        },
      }),
      this.debts(),
    ]);
    return {
      today: {
        paidAmount: paid._sum.amount ?? 0,
        paidCount: paid._count,
        queued,
        failed,
        debtors: debts.length,
      },
      actionRequired: await Promise.all(
        actionRequired.map(async (transfer) => ({
          ...this.toTransferView(transfer),
          ...(await this.retryable(transfer)),
        })),
      ),
      waiting: this.groupWaiting(waiting),
      setAsidePayments: setAside.map((payment) => ({
        id: payment.id,
        bookingId: payment.booking.id,
        bookingReference: payment.booking.reference,
        renter: shortName(payment.renter),
        method: payment.method,
        network: payment.network,
        phone: maskedPhone(payment.phone),
        expectedAmount: payment.amount,
        receivedAmount: payment.receivedAmount!,
        receivedCurrency: payment.receivedCurrency!,
        receivedAt: payment.completedAt!.toISOString(),
        refunded: payment.transfers.length > 0,
        refundStatus: payment.transfers[0]?.status ?? null,
      })),
      debts,
    };
  }

  // Relance d'un virement à corriger ou en attente : essais à zéro, vers le compte actuel du
  // bénéficiaire (le délai de sécurité d'un nouveau compte s'applique toujours).
  async retry(admin: AuthenticatedUser, transferId: string, context: RequestContext) {
    const transfer = await this.prisma.transfer.findUnique({
      where: { id: transferId },
      include: transferInclude,
    });
    if (!transfer) throw new NotFoundException('Virement introuvable.');
    const check = await this.retryable(transfer);
    if (!check.retryable) throw new ConflictException(check.blockedBy);
    const { count } = await this.prisma.transfer.updateMany({
      where: { id: transferId, status: transfer.status, updatedAt: transfer.updatedAt },
      data: {
        status: 'READY',
        waitingFor: null,
        attempts: 0,
        nextAttemptAt: null,
        // Un envoi resté sans réponse garde son motif : sa destination et sa clé ne changent pas.
        ...(transfer.failureReason === 'PROVIDER_UNAVAILABLE' ? {} : { failureReason: null }),
      },
    });
    if (count === 0) throw new ConflictException('Ce virement a changé : rechargez la liste.');
    await this.transfers.schedule([transferId]);
    await this.audit.record({
      action: 'admin.transfer.retried',
      actorId: admin.id,
      targetType: 'transfer',
      targetId: transferId,
      ...context,
      metadata: {
        from: transfer.status,
        waitingFor: transfer.waitingFor,
        failureReason: transfer.failureReason,
        amount: transfer.amount,
      },
    });
    return this.toTransferView(
      await this.prisma.transfer.findUniqueOrThrow({
        where: { id: transferId },
        include: transferInclude,
      }),
    );
  }

  // Après une recharge du solde chez l'agrégateur : relance tous les virements de ce réseau qui
  // l'attendaient.
  async retryWaiting(admin: AuthenticatedUser, network: MobileNetwork, context: RequestContext) {
    const waiting = await this.prisma.transfer.findMany({
      where: { status: 'READY', waitingFor: { in: [...WAITS] }, network },
      select: { id: true },
    });
    const ids = waiting.map(({ id }) => id);
    if (ids.length === 0) {
      throw new ConflictException('Aucun virement de ce réseau n’attend de solde.');
    }
    await this.prisma.transfer.updateMany({
      where: { id: { in: ids }, status: 'READY', waitingFor: { in: [...WAITS] } },
      data: { waitingFor: null, nextAttemptAt: null, failureReason: null },
    });
    await this.transfers.schedule(ids);
    await this.audit.record({
      action: 'admin.transfer.retried',
      actorId: admin.id,
      targetType: 'network',
      targetId: network,
      ...context,
      metadata: { network, transfers: ids.length },
    });
    return { network, retried: ids.length };
  }

  // Remboursement en totalité d'un paiement mis de côté (montant ou devise inattendus). Une seule
  // fois : la clé du virement l'empêche aussi.
  async refundSetAside(admin: AuthenticatedUser, paymentId: string, context: RequestContext) {
    const found = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!found) throw new NotFoundException('Paiement introuvable.');
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId}::uuid FOR UPDATE`;
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      if (payment.status !== 'SET_ASIDE') {
        throw new ConflictException('Ce paiement n’est pas mis de côté.');
      }
      const done = await tx.transfer.count({
        where: { paymentId, reason: 'SET_ASIDE_REFUND' },
      });
      if (done > 0) throw new ConflictException('Ce paiement est déjà remboursé.');
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: payment.bookingId },
        include: {
          vehicle: { select: { make: true, model: true } },
          renter: { select: { phone: true, phoneVerifiedAt: true } },
        },
      });
      // Dans une autre devise, le montant d'origine en FCFA est rendu.
      const amount = payment.receivedCurrency === 'XOF' ? payment.receivedAmount! : payment.amount;
      const refund = await this.transfers.createRefund(tx, {
        bookingId: booking.id,
        renterId: payment.renterId,
        renterPhone: booking.renter.phoneVerifiedAt ? booking.renter.phone : null,
        reason: 'SET_ASIDE_REFUND',
        amount,
        source: payment,
        key: payment.id,
      });
      const notification = await this.notifications.record(
        {
          userId: payment.renterId,
          type: 'PAYMENT_REFUNDED',
          title: 'Paiement remboursé',
          body: `Le montant reçu pour la ${booking.vehicle.make} ${booking.vehicle.model} ${period(booking)} ne correspondait pas à la réservation. Il vous est remboursé en totalité (${formatFcfa(amount)}) ${refund.destination}.`,
          link: `/compte/reservations/${booking.id}`,
        },
        tx,
      );
      return { amount, ids: refund.ids, notificationId: notification.id, bookingId: booking.id };
    });
    await this.notifications.scheduleEmail(result.notificationId);
    await this.transfers.schedule(result.ids);
    await this.audit.record({
      action: 'admin.payment.set_aside_refunded',
      actorId: admin.id,
      targetType: 'payment',
      targetId: paymentId,
      ...context,
      metadata: { bookingId: result.bookingId, amount: result.amount },
    });
    return { paymentId, amount: result.amount, transferIds: result.ids };
  }

  // Bénéficiaires qui doivent une somme décidée lors d'un litige, et ce qui a déjà été retenu.
  private async debts() {
    const sums = await this.prisma.ledgerEntry.groupBy({
      by: ['ownerUserId', 'agencyId', 'type'],
      where: { type: { in: ['DEBT', 'DEBT_SETTLED'] } },
      _sum: { amount: true },
    });
    const byBeneficiary = new Map<
      string,
      { ownerUserId: string | null; agencyId: string | null; debt: number; settled: number }
    >();
    for (const row of sums) {
      const key = `${row.ownerUserId ?? ''}:${row.agencyId ?? ''}`;
      const entry = byBeneficiary.get(key) ?? {
        ownerUserId: row.ownerUserId,
        agencyId: row.agencyId,
        debt: 0,
        settled: 0,
      };
      if (row.type === 'DEBT') entry.debt += row._sum.amount ?? 0;
      else entry.settled += row._sum.amount ?? 0;
      byBeneficiary.set(key, entry);
    }
    const open = [...byBeneficiary.values()].filter((entry) => entry.debt > entry.settled);
    const [owners, agencies] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: open.flatMap((entry) => entry.ownerUserId ?? []) } },
        select: { id: true, firstName: true, lastName: true },
      }),
      this.prisma.agency.findMany({
        where: { id: { in: open.flatMap((entry) => entry.agencyId ?? []) } },
        select: { id: true, name: true },
      }),
    ]);
    return open
      .map((entry) => {
        const agency = agencies.find(({ id }) => id === entry.agencyId);
        const owner = owners.find(({ id }) => id === entry.ownerUserId);
        return {
          ownerUserId: entry.ownerUserId,
          agencyId: entry.agencyId,
          name: agency?.name ?? (owner ? `${owner.firstName} ${owner.lastName}` : '—'),
          debtAmount: entry.debt,
          settledAmount: entry.settled,
          remainingAmount: entry.debt - entry.settled,
        };
      })
      .sort((a, b) => b.remainingAmount - a.remainingAmount);
  }

  // Un virement ne repart que s'il ne peut pas avoir abouti et que sa destination le permet.
  private async retryable(
    transfer: Transfer,
  ): Promise<{ retryable: boolean; blockedBy: string | null }> {
    const no = (blockedBy: string) => ({ retryable: false, blockedBy });
    if (transfer.status === 'READY' && WAITS.some((wait) => wait === transfer.waitingFor)) {
      return { retryable: true, blockedBy: null };
    }
    if (transfer.status !== 'ACTION_REQUIRED') {
      return no(
        transfer.status === 'SUCCEEDED'
          ? 'Ce virement est déjà reçu.'
          : 'Ce virement est en cours ou attend autre chose : il ne peut pas être relancé.',
      );
    }
    // Essais épuisés sans réponse : même destination, même clé, l'agrégateur retrouve l'envoi.
    if (transfer.failureReason === 'PROVIDER_UNAVAILABLE')
      return { retryable: true, blockedBy: null };
    if (transfer.kind === 'REFUND') {
      return no('Le locataire doit d’abord choisir le réseau de son numéro depuis la réservation.');
    }
    const account = await activeAccount(this.prisma, transfer);
    if (!account || account.id === transfer.payoutAccountId) {
      return no('Le bénéficiaire doit d’abord corriger son compte de versement.');
    }
    return { retryable: true, blockedBy: null };
  }

  private groupWaiting(transfers: TransferRow[]) {
    const groups = new Map<string, TransferRow[]>();
    for (const transfer of transfers) {
      const key = transfer.network ?? 'NONE';
      groups.set(key, [...(groups.get(key) ?? []), transfer]);
    }
    return [...groups.entries()].map(([network, rows]) => ({
      network: network === 'NONE' ? null : (network as MobileNetwork),
      count: rows.length,
      totalAmount: rows.reduce((total, row) => total + row.amount, 0),
      oldestAt: rows[0].createdAt.toISOString(),
      transfers: rows.map((row) => this.toTransferView(row)),
    }));
  }

  private toTransferView(transfer: TransferRow) {
    return {
      id: transfer.id,
      kind: transfer.kind,
      reason: transfer.reason,
      status: transfer.status,
      waitingFor: transfer.waitingFor,
      bookingId: transfer.bookingId,
      bookingReference: transfer.booking.reference,
      recipient: recipientOf(transfer),
      amount: transfer.amount,
      network: transfer.network,
      phone: maskedPhone(transfer.phone),
      failureReason: transfer.failureReason,
      failure: transfer.failureReason ? transferFailureMessage(transfer.failureReason) : null,
      attempts: transfer.attempts,
      nextAttemptAt: transfer.nextAttemptAt?.toISOString() ?? null,
      createdAt: transfer.createdAt.toISOString(),
      updatedAt: transfer.updatedAt.toISOString(),
    };
  }
}
