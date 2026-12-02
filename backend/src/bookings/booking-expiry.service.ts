import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import type { Env } from '../config/env.schema.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PaymentJobs } from '../payments/payment-jobs.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toPublisher } from '../vehicles/listings.service.js';
import { bookingManagers, notifyMissionRemoved, period, shortName } from './booking-messages.js';

export const BOOKING_EXPIRY_POLICY = {
  sweepEveryMinutes: 15,
  batchSize: 200,
} as const;

type Stage = 'response' | 'payment';

const expiringInclude = {
  vehicle: { select: { make: true, model: true } },
  renter: { select: { firstName: true, lastName: true } },
  ownerUser: { select: { firstName: true, lastName: true } },
  agency: { select: { name: true } },
} satisfies Prisma.BookingInclude;

// Échéance dépassée : demande sans réponse (PENDING) ou réservation acceptée non payée (ACCEPTED). Un
// paiement lancé avant l'échéance et toujours en attente la repousse de quelques minutes (délai de
// grâce, PAIEMENTS.md) : la réservation n'expire pas pendant que le locataire valide sur son téléphone.
const overdue = (now: Date, graceMinutes: number): Prisma.BookingWhereInput => ({
  OR: [
    { status: 'PENDING', respondBy: { lte: now } },
    {
      status: 'ACCEPTED',
      payBy: { lte: now },
      payments: {
        none: {
          status: 'PENDING',
          createdAt: { gt: new Date(now.getTime() - graceMinutes * 60_000) },
        },
      },
    },
  ],
});

@Injectable()
export class BookingExpiryService implements OnModuleInit {
  private readonly graceMinutes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly paymentJobs: PaymentJobs,
    config: ConfigService<Env, true>,
  ) {
    this.graceMinutes = config.get('PAYMENT_GRACE_MINUTES', { infer: true });
  }

  onModuleInit(): void {
    this.paymentJobs.handle('booking-expire', async ({ bookingId }) => {
      await this.expire(bookingId);
    });
  }

  // Rattrape toutes les échéances dépassées (ou seulement celles d'un locataire).
  async run(now = new Date(), where: Prisma.BookingWhereInput = {}): Promise<number> {
    let expired = 0;
    for (;;) {
      const batch = await this.prisma.booking.findMany({
        where: { AND: [where, overdue(now, this.graceMinutes)] },
        orderBy: { id: 'asc' },
        take: BOOKING_EXPIRY_POLICY.batchSize,
        select: { id: true },
      });
      for (const { id } of batch) {
        if (await this.expire(id, now)) expired++;
      }
      if (batch.length < BOOKING_EXPIRY_POLICY.batchSize) return expired;
    }
  }

  // Sans effet si la réservation a changé entre-temps (réponse, paiement, annulation) ou si l'échéance
  // n'est pas encore atteinte : une même échéance peut être traitée plusieurs fois sans risque.
  async expire(bookingId: string, now = new Date()): Promise<boolean> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findFirst({
        where: { AND: [{ id: bookingId }, overdue(now, this.graceMinutes)] },
        include: expiringInclude,
      });
      if (!booking) return null;
      const stage: Stage = booking.status === 'PENDING' ? 'response' : 'payment';
      // Conditionnelle : un paiement validé ou lancé entre-temps l'emporte.
      const { count } = await tx.booking.updateMany({
        where: {
          AND: [{ id: bookingId, status: booking.status }, overdue(now, this.graceMinutes)],
        },
        data: { status: 'EXPIRED', expiredAt: now },
      });
      if (count === 0) return null;
      if (stage === 'payment') {
        await tx.vehicleUnavailability.deleteMany({ where: { bookingId } });
      }
      await tx.bookingEvent.create({
        data: { bookingId, actorId: null, fromStatus: booking.status, toStatus: 'EXPIRED' },
      });

      const vehicle = `${booking.vehicle.make} ${booking.vehicle.model}`;
      const dates = period(booking);
      const publisher = toPublisher({
        agency: booking.agency,
        owner: booking.ownerUser,
      }).displayName;
      const renter = shortName(booking.renter);
      const managers = await bookingManagers(tx, booking);
      const messages =
        stage === 'response'
          ? {
              renter: {
                title: 'Demande expirée',
                body: `${publisher} n’a pas répondu à temps à votre demande pour la ${vehicle} ${dates}. Aucun montant n’a été prélevé : vous pouvez réserver un autre véhicule.`,
              },
              manager: {
                title: 'Demande expirée',
                body: `La demande de ${renter} pour votre ${vehicle} ${dates} a expiré faute de réponse dans le délai.`,
              },
            }
          : {
              renter: {
                title: 'Réservation expirée',
                body: `Le paiement de votre réservation de la ${vehicle} ${dates} n’a pas été reçu à temps. La réservation est annulée et les dates sont libérées.`,
              },
              manager: {
                title: 'Réservation expirée',
                body: `${renter} n’a pas payé la réservation de votre ${vehicle} ${dates} dans le délai. Les dates sont de nouveau libres.`,
              },
            };
      const notifications = await Promise.all([
        this.notifications.record(
          {
            userId: booking.renterId,
            type: 'BOOKING_EXPIRED',
            ...messages.renter,
            link: `/compte/reservations/${bookingId}`,
          },
          tx,
        ),
        ...managers.map((userId) =>
          this.notifications.record(
            {
              userId,
              type: 'BOOKING_EXPIRED',
              ...messages.manager,
              link: `/compte/demandes/${bookingId}`,
            },
            tx,
          ),
        ),
      ]);
      return {
        stage,
        notificationIds: [
          ...notifications.map(({ id }) => id),
          ...(await notifyMissionRemoved(this.notifications, tx, booking, 'a expiré')),
        ],
      };
    });
    if (!outcome) return false;

    await Promise.all(outcome.notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.audit.record({
      action: 'booking.expired',
      targetType: 'booking',
      targetId: bookingId,
      metadata: { stage: outcome.stage },
    });
    return true;
  }
}
