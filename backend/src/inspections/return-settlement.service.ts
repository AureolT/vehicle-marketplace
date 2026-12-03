import { ConflictException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../auth/session.service.js';
import { bookingManagers, formatFcfa, period, shortName } from '../bookings/booking-messages.js';
import type { Inspection, InspectionAnswerMethod, Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PayoutsService } from '../payments/payouts.service.js';
import { TransfersService } from '../payments/transfers.service.js';
import { DisputesService, type ReturnEffect } from '../disputes/disputes.service.js';
import { depositSettlement } from './inspection-rules.js';
import { ReviewsService } from '../reviews/reviews.service.js';

// Fin de la location : le locataire accepte (application, code SMS, ou tacitement), conteste la
// retenue, ou aucun état des lieux de retour n'a été envoyé dans le délai.
export type ReturnOutcome = 'ACCEPTED' | 'TACIT' | 'CONTESTED' | 'NO_RETURN';

export const settlementBookingInclude = {
  vehicle: { select: { make: true, model: true } },
  renter: { select: { firstName: true, lastName: true, phone: true, phoneVerifiedAt: true } },
} satisfies Prisma.BookingInclude;

type SettlementBooking = Prisma.BookingGetPayload<{ include: typeof settlementBookingInclude }>;

interface SettlementInput {
  outcome: ReturnOutcome;
  // Absent quand aucun état des lieux de retour n'a été envoyé.
  inspection: Inspection | null;
  method?: Exclude<InspectionAnswerMethod, 'TACIT'>;
  comment?: string | null;
  actorId: string | null;
  now: Date;
}

export interface Settlement {
  bookingId: string;
  outcome: ReturnOutcome;
  method: InspectionAnswerMethod | null;
  refundAmount: number;
  retentionAmount: number;
  refundIds: string[];
  payoutIds: string[];
  holdUntil: Date | null;
  // Litige ouvert sur la réservation, ou ouvert par la contestation.
  disputeReference: string | null;
  completedAt: Date;
  notificationIds: string[];
}

const AUDIT_ACTIONS: Record<ReturnOutcome, string> = {
  ACCEPTED: 'inspection.accepted',
  TACIT: 'inspection.accepted_tacitly',
  CONTESTED: 'inspection.contested',
  NO_RETURN: 'booking.closed_without_return',
};

const renterLink = (bookingId: string) => `/compte/reservations/${bookingId}/etat-des-lieux/retour`;
const managerLink = (bookingId: string) => `/compte/demandes/${bookingId}/etat-des-lieux/retour`;

// Règlement de la caution (ETATS_DES_LIEUX.md, « Argent ») : la réservation passe à Terminée ; la
// caution moins la retenue est remboursée au locataire (DEPOSIT_RETURN) ; la retenue acceptée est
// versée au bénéficiaire sans commission (DEPOSIT_RETENTION) ; contestée, elle reste conservée par la
// plateforme jusqu'au litige (phase 9). Appelé sous le verrou de la réservation ; les clés uniques des
// virements empêchent un second règlement. La contestation ouvre un litige (ou rejoint celui qui est
// ouvert) ; un litige ouvert par le loueur fait attendre toute la caution jusqu'à la décision.
@Injectable()
export class ReturnSettlementService {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly transfers: TransfersService,
    private readonly payouts: PayoutsService,
    private readonly audit: AuditService,
    private readonly reviews: ReviewsService,
    private readonly disputes: DisputesService,
  ) {}

  async settle(
    tx: Prisma.TransactionClient,
    booking: SettlementBooking,
    input: SettlementInput,
  ): Promise<Settlement> {
    const { outcome, inspection, now } = input;
    const { refundAmount, retentionAmount } = depositSettlement(
      booking.depositAmount,
      inspection && outcome !== 'NO_RETURN' ? inspection.retentionAmount : 0,
    );
    const method: InspectionAnswerMethod | null =
      outcome === 'NO_RETURN' ? null : outcome === 'TACIT' ? 'TACIT' : (input.method ?? 'APP');
    if (inspection && outcome !== 'NO_RETURN') {
      await tx.inspection.update({
        where: { id: inspection.id },
        data: {
          status: outcome === 'CONTESTED' ? 'CONTESTED' : 'SIGNED',
          answeredAt: now,
          answerMethod: method,
          renterComment: input.comment ?? null,
        },
      });
    }
    const { count } = await tx.booking.updateMany({
      where: { id: booking.id, status: 'IN_PROGRESS' },
      data: { status: 'COMPLETED', completedAt: now },
    });
    if (count === 0) throw new ConflictException('La location est déjà terminée.');
    await tx.bookingEvent.create({
      data: {
        bookingId: booking.id,
        actorId: input.actorId,
        fromStatus: 'IN_PROGRESS',
        toStatus: 'COMPLETED',
      },
    });

    const dispute = await this.disputes.onReturn(tx, booking, {
      contested: outcome === 'CONTESTED',
      retentionAmount,
      comment: input.comment ?? null,
      now,
    });
    const payment = await tx.payment.findFirst({ where: { bookingId: booking.id, applied: true } });
    const refund =
      payment && !dispute.holdDeposit
        ? await this.transfers.createRefund(tx, {
            bookingId: booking.id,
            renterId: booking.renterId,
            renterPhone: booking.renter.phoneVerifiedAt ? booking.renter.phone : null,
            reason: 'DEPOSIT_RETURN',
            amount: refundAmount,
            source: payment,
            key: booking.id,
          })
        : null;
    const payout =
      retentionAmount > 0 && outcome !== 'CONTESTED' && !dispute.holdDeposit
        ? await this.payouts.createPayout(tx, {
            booking,
            reason: 'DEPOSIT_RETENTION',
            grossAmount: retentionAmount,
            commissionAmount: 0,
          })
        : null;

    const messages = this.messages(booking, input, {
      refundAmount,
      retentionAmount,
      destination: refund?.destination ?? '',
      dispute,
    });
    const managers = await bookingManagers(tx, booking);
    const notifications = await Promise.all([
      this.notifications.record(
        { userId: booking.renterId, link: renterLink(booking.id), ...messages.renter },
        tx,
      ),
      ...managers.map((userId) =>
        this.notifications.record(
          { userId, link: managerLink(booking.id), ...messages.managers },
          tx,
        ),
      ),
    ]);
    // La location a eu lieu : les deux parties sont invitées à laisser un avis (CU-AVI-01).
    const invitations = await this.reviews.invite(tx, booking.id, now);
    return {
      bookingId: booking.id,
      outcome,
      method,
      refundAmount,
      retentionAmount,
      refundIds: refund?.ids ?? [],
      payoutIds: payout?.ids ?? [],
      holdUntil: payout?.holdUntil ?? null,
      disputeReference: dispute.reference,
      completedAt: now,
      notificationIds: [
        ...notifications.map(({ id }) => id),
        ...(payout?.notificationIds ?? []),
        ...invitations,
      ],
    };
  }

  // Après validation de la transaction : e-mails, envoi des virements, journal d'audit.
  async afterCommit(
    settlement: Settlement,
    actorId: string | null,
    context: Partial<RequestContext> = {},
  ) {
    await Promise.all(settlement.notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.transfers.schedule(settlement.refundIds);
    await this.transfers.schedule(settlement.payoutIds, settlement.holdUntil);
    await this.reviews.schedule(settlement.bookingId, settlement.completedAt);
    await this.audit.record({
      action: AUDIT_ACTIONS[settlement.outcome],
      actorId,
      targetType: 'booking',
      targetId: settlement.bookingId,
      ...context,
      metadata: {
        method: settlement.method,
        refundAmount: settlement.refundAmount,
        retentionAmount: settlement.retentionAmount,
        dispute: settlement.disputeReference,
      },
    });
  }

  private messages(
    booking: SettlementBooking,
    input: SettlementInput,
    money: {
      refundAmount: number;
      retentionAmount: number;
      destination: string;
      dispute: ReturnEffect;
    },
  ) {
    const vehicle = `${booking.vehicle.make} ${booking.vehicle.model}`;
    const dates = period(booking);
    const renter = shortName(booking.renter);
    const { refundAmount, retentionAmount, destination, dispute } = money;
    const deposit = formatFcfa(booking.depositAmount);
    if (dispute.holdDeposit) {
      // Litige du loueur ouvert : la caution attend la décision, quelle que soit la réponse.
      const contested =
        input.outcome === 'CONTESTED'
          ? ` Votre contestation de la retenue de ${formatFcfa(retentionAmount)} rejoint le litige ${dispute.reference}.`
          : '';
      return {
        renter: {
          type: 'RENTAL_COMPLETED' as const,
          title: 'Location terminée',
          body: `La location de la ${vehicle} ${dates} est terminée.${contested} Votre caution de ${deposit} reste conservée par Dohoun jusqu’à la décision sur le litige ${dispute.reference}.`,
        },
        managers: {
          type:
            input.outcome === 'CONTESTED'
              ? ('RETENTION_CONTESTED' as const)
              : ('RENTAL_COMPLETED' as const),
          title: input.outcome === 'CONTESTED' ? 'Retenue contestée' : 'Location terminée',
          body: `La location de la ${vehicle} ${dates} est terminée.${input.outcome === 'CONTESTED' ? ` ${renter} conteste la retenue de ${formatFcfa(retentionAmount)}${input.comment ? ` : « ${input.comment} »` : ''}.` : ''} La caution reste conservée par Dohoun jusqu’à la décision sur le litige ${dispute.reference}.`,
        },
      };
    }
    const refunded =
      refundAmount > 0
        ? ` ${formatFcfa(refundAmount)} de votre caution vous sont rendus ${destination}.`
        : '';
    switch (input.outcome) {
      case 'CONTESTED':
        return {
          renter: {
            type: 'RENTAL_COMPLETED' as const,
            title: 'Contestation enregistrée',
            body: `La location de la ${vehicle} ${dates} est terminée.${refunded} La retenue contestée de ${formatFcfa(retentionAmount)} reste conservée par Dohoun jusqu’à la décision sur le litige ${dispute.reference}, où vous pouvez ajouter vos explications et photos.`,
          },
          managers: {
            type: 'RETENTION_CONTESTED' as const,
            title: 'Retenue contestée',
            body: `${renter} conteste la retenue de ${formatFcfa(retentionAmount)} sur la location de la ${vehicle} ${dates} : « ${input.comment} ». La somme reste conservée par Dohoun jusqu’à la décision sur le litige ${dispute.reference}, où vous pouvez répondre sous 48 heures.`,
          },
        };
      case 'NO_RETURN':
        return {
          renter: {
            type: 'RENTAL_COMPLETED' as const,
            title: 'Location terminée',
            body: `La location de la ${vehicle} ${dates} est terminée. Aucun état des lieux de retour n’a été fait dans le délai${booking.depositAmount > 0 ? ` : votre caution de ${deposit} vous est rendue ${destination}` : ''}.`,
          },
          managers: {
            type: 'RENTAL_COMPLETED' as const,
            title: 'Location close sans état des lieux de retour',
            body: `Sans état des lieux de retour dans le délai, la location de la ${vehicle} ${dates} est terminée${booking.depositAmount > 0 ? ' et la caution rendue au locataire' : ''}. Une réclamation passe désormais par un litige.`,
          },
        };
      default: {
        const tacit = input.outcome === 'TACIT';
        const kept =
          retentionAmount > 0
            ? ` La retenue de ${formatFcfa(retentionAmount)} est versée au loueur.`
            : '';
        return {
          renter: {
            type: 'RENTAL_COMPLETED' as const,
            title: 'Location terminée',
            body: `${tacit ? 'Sans réponse dans le délai, l’état des lieux de retour est accepté. ' : ''}La location de la ${vehicle} ${dates} est terminée.${refunded}${kept}`,
          },
          managers: {
            type: 'RENTAL_COMPLETED' as const,
            title: 'Location terminée',
            body: `${tacit ? 'Sans réponse du locataire dans le délai, l’état des lieux de retour est accepté.' : `${renter} a accepté l’état des lieux de retour.`} La location de la ${vehicle} ${dates} est terminée.${retentionAmount > 0 ? ` Votre retenue de ${formatFcfa(retentionAmount)} est en route.` : ''}`,
          },
        };
      }
    }
  }
}
