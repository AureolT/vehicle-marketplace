import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { bookingManagers, formatFcfa, period, shortName } from '../bookings/booking-messages.js';
import { DISPUTE_CLOSED } from '../common/http/error-codes.js';
import { FileStorage } from '../files/file-storage.js';
import { FILE_POLICY } from '../files/files.schemas.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { beneficiaryOf } from '../payments/beneficiary.js';
import { PayoutsService } from '../payments/payouts.service.js';
import { TransfersService } from '../payments/transfers.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type DecisionAmounts,
  type DecisionContext,
  type DecisionInput,
  decisionAmounts,
  DISPUTE_POLICY,
  maxRenterRefund,
  suggestedDecision,
} from './dispute-rules.js';
import {
  depositHeld,
  disputeInclude,
  isOpen,
  laterOf,
  lockBookingRow,
  lockDisputeRow,
  managerDisputeLink,
  OPEN_STATUSES,
  renterDisputeLink,
  toDisputeView,
} from './dispute-views.js';
import type { DecisionInputBody, DisputeListQuery } from './disputes.schemas.js';

const bookingInclude = {
  vehicle: { select: { make: true, model: true } },
  renter: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      phoneVerifiedAt: true,
    },
  },
  ownerUser: { select: { id: true, firstName: true, lastName: true } },
  agency: { select: { id: true, name: true } },
} satisfies Prisma.BookingInclude;

type DecisionBooking = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

const ownerName = (booking: DecisionBooking) =>
  booking.agency?.name ?? (booking.ownerUser ? shortName(booking.ownerUser) : 'Loueur');

// Litiges côté opératrice (CU-LIT-02) : file par échéance, dossier, aperçu et décision.
@Injectable()
export class DisputeDecisionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly payouts: PayoutsService,
    private readonly transfers: TransfersService,
  ) {}

  async list(query: DisputeListQuery, now = new Date()) {
    const open = query.state === 'open';
    const where: Prisma.DisputeWhereInput = {
      status: open ? { in: [...OPEN_STATUSES] } : { in: ['RESOLVED', 'WITHDRAWN'] },
    };
    const [rows, total] = await Promise.all([
      this.prisma.dispute.findMany({
        where,
        orderBy: open ? [{ decideBy: 'asc' }, { createdAt: 'asc' }] : [{ updatedAt: 'desc' }],
        skip: (query.page - 1) * DISPUTE_POLICY.pageSize,
        take: DISPUTE_POLICY.pageSize,
        include: { booking: { include: bookingInclude } },
      }),
      this.prisma.dispute.count({ where }),
    ]);
    return {
      data: rows.map((row) => ({
        id: row.id,
        reference: row.reference,
        reason: row.reason,
        status: row.status,
        openedBy: row.openedBy,
        automatic: row.automatic,
        bookingId: row.bookingId,
        bookingReference: row.booking.reference,
        vehicle: `${row.booking.vehicle.make} ${row.booking.vehicle.model}`,
        renter: shortName(row.booking.renter),
        owner: ownerName(row.booking),
        contestedAmount: row.contestedAmount,
        respondBy: row.respondBy.toISOString(),
        decideBy: row.decideBy.toISOString(),
        overdue: isOpen(row.status) && row.decideBy < now,
        createdAt: row.createdAt.toISOString(),
        closedAt: (row.resolvedAt ?? row.withdrawnAt)?.toISOString() ?? null,
      })),
      page: query.page,
      pageSize: DISPUTE_POLICY.pageSize,
      total,
    };
  }

  // Tout ce qu'il faut pour trancher : réservation, contrat, états des lieux, argent, historique.
  async dossier(admin: AuthenticatedUser, disputeId: string) {
    const dispute = await this.prisma.dispute.findUnique({
      where: { id: disputeId },
      include: disputeInclude,
    });
    if (!dispute) throw new NotFoundException('Litige introuvable.');
    const bookingId = dispute.bookingId;
    const [booking, contract, inspections, payments, transfers, history] = await Promise.all([
      this.prisma.booking.findUniqueOrThrow({ where: { id: bookingId }, include: bookingInclude }),
      this.prisma.contract.findUnique({ where: { bookingId } }),
      this.prisma.inspection.findMany({
        where: { bookingId, status: { not: 'DRAFT' } },
        orderBy: { kind: 'asc' },
        include: {
          files: { orderBy: { createdAt: 'asc' } },
          damages: {
            orderBy: { createdAt: 'asc' },
            include: { files: { orderBy: { createdAt: 'asc' } } },
          },
        },
      }),
      this.prisma.payment.findMany({ where: { bookingId }, orderBy: { createdAt: 'asc' } }),
      this.prisma.transfer.findMany({
        where: { bookingId },
        orderBy: [{ createdAt: 'asc' }, { part: 'asc' }],
      }),
      this.prisma.bookingEvent.findMany({ where: { bookingId }, orderBy: { createdAt: 'asc' } }),
    ]);
    const context = await this.context(
      this.prisma as unknown as Prisma.TransactionClient,
      dispute,
      booking,
    );
    const photo = async (file: { kind: string; storageKey: string; createdAt: Date }) => ({
      kind: file.kind,
      url: await this.storage.signedUrl(file.storageKey, FILE_POLICY.signedUrlSeconds),
      takenAt: file.createdAt.toISOString(),
    });
    return {
      dispute: await toDisputeView(this.storage, dispute, { side: 'OPERATOR', userId: admin.id }),
      booking: {
        id: booking.id,
        reference: booking.reference,
        status: booking.status,
        vehicle: `${booking.vehicle.make} ${booking.vehicle.model}`,
        startsOn: booking.startsOn.toISOString().slice(0, 10),
        endsOn: booking.endsOn.toISOString().slice(0, 10),
        days: booking.days,
        withDriver: booking.withDriver,
        totalAmount: booking.totalAmount,
        depositAmount: booking.depositAmount,
        commissionRateBps: booking.commissionRateBps,
        startedAt: booking.startedAt?.toISOString() ?? null,
        completedAt: booking.completedAt?.toISOString() ?? null,
        renter: {
          id: booking.renter.id,
          name: `${booking.renter.firstName} ${booking.renter.lastName}`,
          email: booking.renter.email,
          phone: booking.renter.phone,
        },
        owner: {
          name:
            booking.agency?.name ??
            (booking.ownerUser
              ? `${booking.ownerUser.firstName} ${booking.ownerUser.lastName}`
              : 'Loueur'),
          agency: booking.agency !== null,
          profileId: booking.agency?.id ?? booking.ownerUser!.id,
        },
      },
      contract: contract
        ? {
            templateVersion: contract.templateVersion,
            sha256: contract.sha256,
            createdAt: contract.createdAt.toISOString(),
          }
        : null,
      inspections: await Promise.all(
        inspections.map(async (inspection) => ({
          kind: inspection.kind,
          status: inspection.status,
          odometerKm: inspection.odometerKm,
          fuelLevel: inspection.fuelLevel,
          cleanliness: inspection.cleanliness,
          notes: inspection.notes,
          submittedAt: inspection.submittedAt?.toISOString() ?? null,
          answeredAt: inspection.answeredAt?.toISOString() ?? null,
          retentionAmount: inspection.retentionAmount,
          retentionReason: inspection.retentionReason,
          retentionComment: inspection.retentionComment,
          renterComment: inspection.renterComment,
          photos: await Promise.all(
            inspection.files.filter((file) => file.kind !== 'DAMAGE').map(photo),
          ),
          damages: await Promise.all(
            inspection.damages.map(async (damage) => ({
              area: damage.area,
              description: damage.description,
              photos: await Promise.all(damage.files.map(photo)),
            })),
          ),
        })),
      ),
      payments: payments.map((payment) => ({
        id: payment.id,
        status: payment.status,
        method: payment.method,
        amount: payment.amount,
        applied: payment.applied,
        completedAt: payment.completedAt?.toISOString() ?? null,
      })),
      transfers: transfers.map((transfer) => ({
        id: transfer.id,
        kind: transfer.kind,
        reason: transfer.reason,
        status: transfer.status,
        waitingFor: transfer.waitingFor,
        amount: transfer.amount,
        grossAmount: transfer.grossAmount,
        createdAt: transfer.createdAt.toISOString(),
      })),
      history: history.map((event) => ({
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
        createdAt: event.createdAt.toISOString(),
      })),
      limits: {
        noShow: context.noShow,
        depositHeld: context.depositHeld,
        maxRenterRefund: maxRenterRefund(context),
        heldPayoutAmount: context.heldPayoutAmount,
        suggested: suggestedDecision(context),
      },
    };
  }

  async preview(disputeId: string, input: DecisionInput) {
    const dispute = await this.prisma.dispute.findUnique({ where: { id: disputeId } });
    if (!dispute) throw new NotFoundException('Litige introuvable.');
    if (!isOpen(dispute.status)) throw this.closed();
    const booking = await this.prisma.booking.findUniqueOrThrow({
      where: { id: dispute.bookingId },
      include: bookingInclude,
    });
    const amounts = this.amounts(
      await this.context(this.prisma as unknown as Prisma.TransactionClient, dispute, booking),
      input,
    );
    const { ownerPayoutCommission: _commission, ...preview } = amounts;
    return preview;
  }

  async decide(
    admin: AuthenticatedUser,
    disputeId: string,
    input: DecisionInputBody,
    context: RequestContext,
  ) {
    const found = await this.prisma.dispute.findUnique({ where: { id: disputeId } });
    if (!found) throw new NotFoundException('Litige introuvable.');
    const result = await this.prisma.$transaction(async (tx) => {
      await lockBookingRow(tx, found.bookingId);
      await lockDisputeRow(tx, disputeId);
      const dispute = await tx.dispute.findUniqueOrThrow({ where: { id: disputeId } });
      if (!isOpen(dispute.status)) throw this.closed();
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: dispute.bookingId },
        include: bookingInclude,
      });
      const decisionContext = await this.context(tx, dispute, booking);
      const amounts = this.amounts(decisionContext, input);
      const now = new Date();
      await tx.dispute.update({
        where: { id: disputeId },
        data: {
          status: 'RESOLVED',
          resolvedAt: now,
          resolvedById: admin.id,
          decision: input.decision,
          depositToOwnerAmount: amounts.depositToOwnerAmount,
          depositToRenterAmount: amounts.depositToRenterAmount,
          renterRefundAmount: amounts.renterRefundAmount,
          commissionRefundAmount: amounts.commissionRefundAmount,
          payoutReductionAmount: amounts.payoutReductionAmount,
          ownerDebtAmount: amounts.ownerDebtAmount,
          ownerPayoutAmount: amounts.ownerPayoutAmount,
        },
      });
      const money = await this.apply(tx, dispute, booking, decisionContext, amounts, now);
      const released = await this.payouts.releaseHeld(tx, booking.id);
      const notificationIds = await this.notifyDecision(tx, dispute.reference, booking, amounts);
      return {
        amounts,
        refundIds: money.refundIds,
        payoutIds: [...money.payoutIds, ...released.ids],
        holdUntil: laterOf(money.holdUntil, released.holdUntil),
        notificationIds: [
          ...notificationIds,
          ...money.notificationIds,
          ...released.notificationIds,
        ],
      };
    });
    await Promise.all(result.notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.transfers.schedule(result.refundIds);
    await this.transfers.schedule(result.payoutIds, result.holdUntil);
    await this.audit.record({
      action: 'dispute.resolved',
      actorId: admin.id,
      targetType: 'dispute',
      targetId: disputeId,
      ...context,
      metadata: { bookingId: found.bookingId, ...result.amounts },
    });
    return this.dossier(admin, disputeId);
  }

  private amounts(context: DecisionContext, input: DecisionInput): DecisionAmounts {
    const result = decisionAmounts(context, {
      depositToOwnerAmount: input.depositToOwnerAmount,
      renterRefundAmount: input.renterRefundAmount,
    });
    if ('error' in result) throw new BadRequestException([result.error]);
    return result.amounts;
  }

  private async context(
    tx: Prisma.TransactionClient,
    dispute: { reason: string },
    booking: DecisionBooking,
  ): Promise<DecisionContext> {
    const noShow = dispute.reason === 'RENTER_NO_SHOW' && booking.status === 'CONFIRMED';
    const [held, priceRefunded, commission, heldPayouts] = await Promise.all([
      noShow ? booking.depositAmount : depositHeld(tx, booking),
      tx.transfer.aggregate({
        where: { bookingId: booking.id, kind: 'REFUND', reason: 'DISPUTE_REFUND' },
        _sum: { amount: true },
      }),
      tx.ledgerEntry.groupBy({
        by: ['type'],
        where: { bookingId: booking.id, type: { in: ['COMMISSION', 'COMMISSION_REFUND'] } },
        _sum: { amount: true },
      }),
      this.payouts.heldPayouts(tx, booking.id),
    ]);
    const sum = (type: string) => commission.find((row) => row.type === type)?._sum.amount ?? 0;
    return {
      noShow,
      totalAmount: booking.totalAmount,
      commissionRateBps: booking.commissionRateBps,
      depositHeld: held,
      priceRefunded: priceRefunded._sum.amount ?? 0,
      commissionTaken: Math.max(sum('COMMISSION') - sum('COMMISSION_REFUND'), 0),
      heldPayoutAmount: heldPayouts.reduce((total, payout) => total + payout.amount, 0),
    };
  }

  // Virements et mouvements de la décision. Le litige est déjà tranché : les versements créés ici ne
  // sont pas retenus par lui.
  private async apply(
    tx: Prisma.TransactionClient,
    dispute: { id: string; reference: string },
    booking: DecisionBooking,
    context: DecisionContext,
    amounts: DecisionAmounts,
    now: Date,
  ) {
    const money = {
      refundIds: [] as string[],
      payoutIds: [] as string[],
      notificationIds: [] as string[],
      holdUntil: null as Date | null,
    };
    const beneficiary = beneficiaryOf(booking);
    const payment = await tx.payment.findFirst({ where: { bookingId: booking.id, applied: true } });
    const refund = async (reason: 'DEPOSIT_RETURN' | 'DISPUTE_REFUND', amount: number) => {
      if (amount === 0 || !payment) return;
      const created = await this.transfers.createRefund(tx, {
        bookingId: booking.id,
        renterId: booking.renterId,
        renterPhone: booking.renter.phoneVerifiedAt ? booking.renter.phone : null,
        reason,
        amount,
        source: payment,
        key: `dispute:${dispute.id}`,
      });
      money.refundIds.push(...created.ids);
    };
    const payout = async (
      reason: 'DEPOSIT_RETENTION' | 'DISPUTE_PAYOUT',
      grossAmount: number,
      commissionAmount: number,
    ) => {
      if (grossAmount === 0) return;
      const created = await this.payouts.createPayout(tx, {
        booking,
        reason,
        grossAmount,
        commissionAmount,
      });
      money.payoutIds.push(...created.ids);
      money.notificationIds.push(...created.notificationIds);
      money.holdUntil = created.holdUntil ?? money.holdUntil;
    };

    // Ce que le loueur rend d'un prix déjà versé : retiré des versements retenus, le reste en dette.
    const ownerShare = amounts.payoutReductionAmount + amounts.ownerDebtAmount;
    const note = `Litige ${dispute.reference}`;
    if (amounts.commissionRefundAmount > 0) {
      await tx.ledgerEntry.create({
        data: {
          type: 'COMMISSION_REFUND',
          amount: amounts.commissionRefundAmount,
          bookingId: booking.id,
          ...beneficiary,
          note,
        },
      });
    }
    if (ownerShare > 0) {
      await tx.ledgerEntry.create({
        data: { type: 'DEBT', amount: ownerShare, bookingId: booking.id, ...beneficiary, note },
      });
    }
    if (amounts.payoutReductionAmount > 0) {
      const reduced = await this.payouts.reduceHeld(tx, booking.id, amounts.payoutReductionAmount);
      await tx.ledgerEntry.create({
        data: {
          type: 'DEBT_SETTLED',
          amount: reduced,
          bookingId: booking.id,
          ...beneficiary,
          note: `${note} : retiré du versement retenu`,
        },
      });
    }

    if (context.noShow) {
      const { count } = await tx.booking.updateMany({
        where: { id: booking.id, status: 'CONFIRMED' },
        data: {
          status: 'CANCELLED',
          cancelledAt: now,
          cancelledBy: 'RENTER',
          cancelReason: 'RENTER_NO_SHOW',
          cancelComment: note,
          renterRefundAmount: amounts.renterRefundAmount + amounts.depositToRenterAmount,
          retainedAmount: booking.totalAmount - amounts.renterRefundAmount,
          retainedCommissionAmount: amounts.ownerPayoutCommission,
        },
      });
      if (count === 0)
        throw new ConflictException('La réservation a changé : rechargez le dossier.');
      await tx.bookingEvent.create({
        data: {
          bookingId: booking.id,
          actorId: null,
          fromStatus: 'CONFIRMED',
          toStatus: 'CANCELLED',
        },
      });
      await tx.vehicleUnavailability.deleteMany({ where: { bookingId: booking.id } });
      await payout(
        'DISPUTE_PAYOUT',
        booking.totalAmount - amounts.renterRefundAmount,
        amounts.ownerPayoutCommission,
      );
    }
    await refund('DISPUTE_REFUND', amounts.renterRefundAmount);
    await refund('DEPOSIT_RETURN', amounts.depositToRenterAmount);
    await payout('DEPOSIT_RETENTION', amounts.depositToOwnerAmount, 0);
    return money;
  }

  private async notifyDecision(
    tx: Prisma.TransactionClient,
    reference: string,
    booking: DecisionBooking,
    amounts: DecisionAmounts,
  ): Promise<string[]> {
    const vehicle = `${booking.vehicle.make} ${booking.vehicle.model}`;
    const dates = period(booking);
    const toRenter = amounts.renterRefundAmount + amounts.depositToRenterAmount;
    const renterBody = `Dohoun a tranché le litige ${reference} sur la location de la ${vehicle} ${dates}.${toRenter > 0 ? ` ${formatFcfa(toRenter)} vous sont rendus.` : ''} Lisez la décision et son explication sur la réservation.`;
    const ownerParts = [
      amounts.depositToOwnerAmount > 0
        ? `${formatFcfa(amounts.depositToOwnerAmount)} de la caution vous sont versés.`
        : '',
      amounts.ownerPayoutAmount > 0
        ? `${formatFcfa(amounts.ownerPayoutAmount)} vous sont versés (commission déduite).`
        : '',
      amounts.ownerDebtAmount > 0
        ? `${formatFcfa(amounts.ownerDebtAmount)} seront retenus sur vos prochains versements.`
        : '',
    ].filter(Boolean);
    const ownerBody = `Dohoun a tranché le litige ${reference} sur la location de la ${vehicle} ${dates}.${ownerParts.length ? ` ${ownerParts.join(' ')}` : ''} Lisez la décision et son explication sur la réservation.`;
    const title = `Litige ${reference} tranché`;
    const ids: string[] = [];
    const renter = await this.notifications.record(
      {
        userId: booking.renterId,
        type: 'DISPUTE_RESOLVED',
        title,
        body: renterBody,
        link: renterDisputeLink(booking.id),
      },
      tx,
    );
    ids.push(renter.id);
    for (const userId of await bookingManagers(tx, booking)) {
      const notification = await this.notifications.record(
        {
          userId,
          type: 'DISPUTE_RESOLVED',
          title,
          body: ownerBody,
          link: managerDisputeLink(booking.id),
        },
        tx,
      );
      ids.push(notification.id);
    }
    return ids;
  }

  private closed() {
    return new ConflictException({ message: 'Ce litige est clos.', code: DISPUTE_CLOSED });
  }
}
