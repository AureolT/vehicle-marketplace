import { Injectable, Logger } from '@nestjs/common';
import type { RequestContext } from '../auth/session.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BookingCancellationService } from './booking-cancellation.service.js';
import { period } from './booking-messages.js';

// Un compte qui ne peut plus louer (suspension, suppression) : ses demandes en attente sont closes.
@Injectable()
export class AccountClosureService {
  private readonly logger = new Logger(AccountClosureService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly cancellations: BookingCancellationService,
  ) {}

  // Demandes en attente reçues par le propriétaire particulier (ou par ses agences, si précisées) :
  // refusées, le locataire prévenu. Dans la transaction de l'action ; renvoie les notifications à envoyer.
  async declineReceived(
    tx: Prisma.TransactionClient,
    {
      userId,
      agencyIds = [],
      actorId,
      now,
    }: {
      userId: string;
      agencyIds?: string[];
      actorId: string;
      now: Date;
    },
  ) {
    const pending = await tx.booking.findMany({
      where: {
        status: 'PENDING',
        OR: [
          { ownerUserId: userId, agencyId: null },
          ...(agencyIds.length > 0 ? [{ agencyId: { in: agencyIds } }] : []),
        ],
      },
      include: { vehicle: { select: { make: true, model: true } } },
    });
    const declined: { bookingId: string; notificationId: string }[] = [];
    for (const booking of pending) {
      const { count } = await tx.booking.updateMany({
        where: { id: booking.id, status: 'PENDING' },
        data: {
          status: 'DECLINED',
          declineReason: 'OTHER',
          respondedAt: now,
          respondedById: actorId,
        },
      });
      if (count === 0) continue;
      await tx.bookingEvent.create({
        data: { bookingId: booking.id, actorId, fromStatus: 'PENDING', toStatus: 'DECLINED' },
      });
      const notification = await this.notifications.record(
        {
          userId: booking.renterId,
          type: 'BOOKING_DECLINED',
          title: 'Demande refusée',
          body: `Le loueur de la ${booking.vehicle.make} ${booking.vehicle.model} ne peut plus recevoir de réservations sur Dohoun : votre demande ${period(booking)} est refusée. Aucun montant n’a été prélevé.`,
          link: `/compte/reservations/${booking.id}`,
        },
        tx,
      );
      declined.push({ bookingId: booking.id, notificationId: notification.id });
    }
    return declined;
  }

  // Demandes envoyées par le compte et pas encore acceptées : retirées comme par le locataire.
  async withdrawSent(
    userId: string,
    { actorId, comment }: { actorId: string; comment: string },
    context: RequestContext,
  ): Promise<number> {
    const pending = await this.prisma.booking.findMany({
      where: { renterId: userId, status: 'PENDING' },
      select: { id: true },
    });
    let withdrawn = 0;
    for (const { id } of pending) {
      try {
        await this.cancellations.cancel(
          { bookingId: id, by: 'RENTER', actorId, reason: 'OTHER', comment },
          context,
        );
        withdrawn++;
      } catch (error) {
        this.logger.warn(`Demande ${id} non retirée : ${(error as Error).message}`);
      }
    }
    return withdrawn;
  }
}
