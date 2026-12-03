import { ConflictException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../auth/session.service.js';
import type {
  Booking,
  BookingCancelReason,
  BookingParty,
  BookingStatus,
} from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PayoutsService } from '../payments/payouts.service.js';
import { TransfersService } from '../payments/transfers.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toPublisher } from '../vehicles/listings.service.js';
import {
  bookingManagers,
  formatFcfa,
  notifyMissionRemoved,
  period,
  shortName,
} from './booking-messages.js';
import { BOOKING_POLICY, cancellationAmounts, departureOf } from './booking-rules.js';

export const CANCEL_REASON_LABELS: Record<BookingCancelReason, string> = {
  PLANS_CHANGED: 'changement de programme',
  FOUND_OTHER_VEHICLE: 'autre véhicule trouvé',
  OWNER_PROBLEM: 'problème avec le loueur',
  VEHICLE_UNAVAILABLE: 'véhicule indisponible',
  BREAKDOWN_OR_ACCIDENT: 'panne ou accident',
  VEHICLE_NOT_PROVIDED: 'véhicule non remis',
  OTHER: 'autre motif',
};

const CANCELLABLE: Record<BookingParty, BookingStatus[]> = {
  RENTER: ['PENDING', 'ACCEPTED', 'CONFIRMED'],
  OWNER: ['ACCEPTED', 'CONFIRMED'],
};

const HOUR_MS = 3600 * 1000;

export interface Cancellation {
  bookingId: string;
  by: BookingParty;
  actorId: string;
  reason?: BookingCancelReason;
  comment?: string;
}

type CancellableStatus = 'PENDING' | 'ACCEPTED' | 'CONFIRMED';

@Injectable()
export class BookingCancellationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly transfers: TransfersService,
    private readonly payouts: PayoutsService,
  ) {}

  // Ce que l'annulation donnerait maintenant ; `problem` explique pourquoi elle est impossible.
  preview(booking: Booking, by: BookingParty, now = new Date()) {
    const departure = departureOf(booking.startsOn);
    const problem = this.problem(booking, by, departure, now);
    const amounts = problem
      ? { late: false, renterRefundAmount: 0, retainedAmount: 0, retainedCommissionAmount: 0 }
      : cancellationAmounts(booking as Booking & { status: CancellableStatus }, by, departure, now);
    return {
      cancellable: problem === null,
      problem,
      paid: booking.status === 'CONFIRMED',
      freeUntil: new Date(departure.getTime() - BOOKING_POLICY.freeCancellationHours * HOUR_MS),
      ...amounts,
    };
  }

  async cancel(input: Cancellation, context: RequestContext, now = new Date()) {
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${input.bookingId}::uuid FOR UPDATE`;
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: input.bookingId },
        include: {
          vehicle: { select: { make: true, model: true } },
          renter: {
            select: { firstName: true, lastName: true, phone: true, phoneVerifiedAt: true },
          },
          ownerUser: { select: { firstName: true, lastName: true } },
          agency: { select: { name: true } },
        },
      });
      const departure = departureOf(booking.startsOn);
      const problem = this.problem(booking, input.by, departure, now);
      if (problem) throw new ConflictException(problem);
      const amounts = cancellationAmounts(
        booking as typeof booking & { status: CancellableStatus },
        input.by,
        departure,
        now,
      );
      const paid = booking.status === 'CONFIRMED';
      // Frais Mobile Money payés par le locataire : rendus en plus si le loueur annule (PAIEMENTS.md,
      // « Frais »). Les montants de la réservation restent ceux de la politique d'annulation.
      const payment = paid
        ? await tx.payment.findFirst({ where: { bookingId: booking.id, applied: true } })
        : null;
      const refundAmount =
        amounts.renterRefundAmount +
        (payment &&
        input.by === 'OWNER' &&
        payment.method === 'MOBILE_MONEY' &&
        payment.feesPaidBy === 'RENTER'
          ? payment.feeAmount
          : 0);

      await tx.booking.update({
        where: { id: booking.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: now,
          cancelledBy: input.by,
          cancelledById: input.actorId,
          cancelReason: input.reason ?? null,
          cancelComment: input.comment ?? null,
          renterRefundAmount: amounts.renterRefundAmount,
          retainedAmount: amounts.retainedAmount,
          retainedCommissionAmount: amounts.retainedCommissionAmount,
        },
      });
      await tx.vehicleUnavailability.deleteMany({ where: { bookingId: booking.id } });
      await tx.bookingEvent.create({
        data: {
          bookingId: booking.id,
          actorId: input.actorId,
          fromStatus: booking.status,
          toStatus: 'CANCELLED',
        },
      });

      // Remboursement créé dans la même opération que l'annulation, une seule fois (CU-PAI-02).
      const refund = payment
        ? await this.transfers.createRefund(tx, {
            bookingId: booking.id,
            renterId: booking.renterId,
            renterPhone: booking.renter.phoneVerifiedAt ? booking.renter.phone : null,
            reason: 'CANCELLATION',
            amount: refundAmount,
            source: payment,
            key: booking.id,
          })
        : null;
      const destination = refund ? ` ${refund.destination}` : '';
      // Annulation tardive : la part retenue, commission déduite, est versée au loueur dès maintenant.
      const payout =
        payment && amounts.retainedAmount > 0
          ? await this.payouts.createPayout(tx, {
              booking,
              reason: 'LATE_CANCELLATION',
              grossAmount: amounts.retainedAmount,
              commissionAmount: amounts.retainedCommissionAmount,
            })
          : null;

      const vehicle = `${booking.vehicle.make} ${booking.vehicle.model}`;
      const dates = period(booking);
      const reason = input.reason ? ` Motif : ${CANCEL_REASON_LABELS[input.reason]}.` : '';
      const managers = await bookingManagers(tx, booking);
      const messages: { userId: string; title: string; body: string; link: string }[] = [];
      const renterLink = `/compte/reservations/${booking.id}`;
      const managerLink = `/compte/demandes/${booking.id}`;

      if (input.by === 'RENTER') {
        const withdrawn = booking.status === 'PENDING';
        const payoutAmount =
          payout?.amounts.amount ?? amounts.retainedAmount - amounts.retainedCommissionAmount;
        for (const userId of managers) {
          messages.push({
            userId,
            title: withdrawn ? 'Demande retirée' : 'Réservation annulée',
            body: `${shortName(booking.renter)} a ${withdrawn ? 'retiré sa demande' : 'annulé sa réservation'} pour votre ${vehicle} ${dates}.${reason} Les dates sont de nouveau libres.${payoutAmount > 0 ? ` Annulation tardive : ${formatFcfa(payoutAmount)} vous seront versés.` : ''}`,
            link: managerLink,
          });
        }
        messages.push({
          userId: booking.renterId,
          title: 'Annulation confirmée',
          body: `Votre ${withdrawn ? 'demande' : 'réservation'} pour la ${vehicle} ${dates} est annulée.${paid ? ` ${formatFcfa(refundAmount)} vous seront remboursés${destination}.` : ' Aucun montant n’a été prélevé.'}`,
          link: renterLink,
        });
      } else {
        const publisher = toPublisher({
          agency: booking.agency,
          owner: booking.ownerUser,
        }).displayName;
        messages.push({
          userId: booking.renterId,
          title: 'Réservation annulée par le loueur',
          body: `${publisher} a annulé votre réservation de la ${vehicle} ${dates}.${reason}${paid ? ` Vous serez remboursé en totalité (${formatFcfa(refundAmount)})${destination}.` : ' Aucun montant n’a été prélevé.'} Vous pouvez réserver un autre véhicule sur les mêmes dates.`,
          link: renterLink,
        });
        for (const userId of managers.filter((id) => id !== input.actorId)) {
          messages.push({
            userId,
            title: 'Réservation annulée',
            body: `La réservation de ${shortName(booking.renter)} pour la ${vehicle} ${dates} a été annulée par l’agence.${reason} Le locataire est remboursé en totalité.`,
            link: managerLink,
          });
        }
      }
      const notifications = await Promise.all(
        messages.map((message) =>
          this.notifications.record({ ...message, type: 'BOOKING_CANCELLED' }, tx),
        ),
      );
      return {
        fromStatus: booking.status,
        amounts,
        transferIds: refund?.ids ?? [],
        payout: payout ? { ids: payout.ids, holdUntil: payout.holdUntil } : null,
        notificationIds: [
          ...notifications.map(({ id }) => id),
          ...(payout?.notificationIds ?? []),
          ...(await notifyMissionRemoved(this.notifications, tx, booking, 'est annulée')),
        ],
      };
    });

    await Promise.all(result.notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.transfers.schedule(result.transferIds);
    if (result.payout) await this.transfers.schedule(result.payout.ids, result.payout.holdUntil);
    await this.audit.record({
      action: 'booking.cancelled',
      actorId: input.actorId,
      targetType: 'booking',
      targetId: input.bookingId,
      ...context,
      metadata: {
        by: input.by,
        fromStatus: result.fromStatus,
        reason: input.reason ?? null,
        renterRefundAmount: result.amounts.renterRefundAmount,
        retainedAmount: result.amounts.retainedAmount,
        retainedCommissionAmount: result.amounts.retainedCommissionAmount,
      },
    });
    return result.amounts;
  }

  private problem(
    booking: Pick<Booking, 'status'>,
    by: BookingParty,
    departure: Date,
    now: Date,
  ): string | null {
    if (booking.status === 'CANCELLED') return 'Cette réservation est déjà annulée.';
    if (booking.status === 'IN_PROGRESS' || booking.status === 'COMPLETED') {
      return 'La location a commencé : signalez le problème en ouvrant un litige.';
    }
    if (booking.status === 'PENDING' && by === 'OWNER') {
      return 'Cette demande n’a pas encore été acceptée : refusez-la plutôt que de l’annuler.';
    }
    if (!CANCELLABLE[by].includes(booking.status)) {
      return 'Cette réservation n’est plus active.';
    }
    if (now >= departure) {
      return 'Le départ est passé : l’annulation n’est plus possible, ouvrez un litige en cas de problème.';
    }
    return null;
  }
}

export const toCancellationDto = (
  booking: Pick<
    Booking,
    | 'status'
    | 'cancelledAt'
    | 'cancelledBy'
    | 'cancelReason'
    | 'renterRefundAmount'
    | 'retainedAmount'
  >,
) =>
  booking.status === 'CANCELLED' && booking.cancelledAt && booking.cancelledBy
    ? {
        cancelledAt: booking.cancelledAt,
        cancelledBy: booking.cancelledBy,
        reason: booking.cancelReason,
        renterRefundAmount: booking.renterRefundAmount ?? 0,
        retainedAmount: booking.retainedAmount ?? 0,
      }
    : null;
