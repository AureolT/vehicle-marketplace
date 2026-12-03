import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  bookingManagers,
  deadlineFormat,
  period,
  shortName,
} from '../bookings/booking-messages.js';
import type { Env } from '../config/env.schema.js';
import type { NotificationType, Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PaymentJobs } from '../payments/payment-jobs.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { addDays, CALENDAR_POLICY, localToday } from '../vehicles/rental-calendar.js';
import {
  type BookingReminderKind,
  reminderDue,
  type ReminderSettings,
  reminderSettings,
} from './reminder-rules.js';

const HOUR_MS = 3600 * 1000;

const reminderInclude = {
  vehicle: {
    select: { make: true, model: true, district: true, city: { select: { name: true } } },
  },
  renter: { select: { firstName: true, lastName: true } },
  ownerUser: { select: { firstName: true, lastName: true } },
  agency: { select: { name: true } },
} satisfies Prisma.BookingInclude;

type ReminderBookingRow = Prisma.BookingGetPayload<{ include: typeof reminderInclude }>;

interface Message {
  userId: string;
  title: string;
  body: string;
  link: string;
}

const TYPE: Record<BookingReminderKind, NotificationType> = {
  RESPONSE: 'BOOKING_RESPONSE_REMINDER',
  PAYMENT: 'PAYMENT_REMINDER',
  DEPARTURE: 'DEPARTURE_REMINDER',
  RETURN: 'RETURN_REMINDER',
};

const timeFormat = new Intl.DateTimeFormat('fr-FR', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: CALENDAR_POLICY.timeZone,
});

// Rappels avant chaque échéance de la réservation (CU-NOT-01), dans l'application et par e-mail, jamais
// par SMS. Le balayage de la file `payments` (toutes les 2 minutes) cherche les rappels dus ; chacun est
// décidé sous le verrou de la réservation et inscrit dans `booking_reminders` : un seul envoi par
// échéance, et aucun si la réservation a changé de statut entre-temps.
@Injectable()
export class BookingRemindersService implements OnModuleInit {
  private readonly logger = new Logger(BookingRemindersService.name);
  readonly settings: ReminderSettings;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: PaymentJobs,
    private readonly notifications: NotificationsService,
    config: ConfigService<Env, true>,
  ) {
    this.settings = reminderSettings(config);
  }

  onModuleInit(): void {
    this.jobs.handle('sweep', async () => {
      await this.sweep();
    });
  }

  async sweep(now = new Date()): Promise<number> {
    const due = await this.candidates(now);
    let sent = 0;
    for (const { id, kind } of due) {
      try {
        if (await this.send(id, kind, now)) sent++;
      } catch (error) {
        this.logger.error(`Rappel ${kind} de la réservation ${id} : ${(error as Error).message}`);
      }
    }
    return sent;
  }

  // Réservations proches d'une échéance et sans ce rappel ; la règle exacte est vérifiée ensuite.
  private async candidates(now: Date) {
    const today = localToday(now);
    const none = (kind: BookingReminderKind) => ({ reminders: { none: { kind } } });
    const select = {
      id: true,
      status: true,
      createdAt: true,
      respondBy: true,
      respondedAt: true,
      payBy: true,
      paidAt: true,
      startedAt: true,
      startsOn: true,
      endsOn: true,
    } as const;
    const s = this.settings;
    const [response, payment, departure, back] = await Promise.all([
      this.prisma.booking.findMany({
        where: {
          status: 'PENDING',
          respondBy: { gt: now, lte: new Date(now.getTime() + s.responseHours * HOUR_MS) },
          ...none('RESPONSE'),
        },
        select,
      }),
      this.prisma.booking.findMany({
        where: {
          status: 'ACCEPTED',
          payBy: { gt: now, lte: new Date(now.getTime() + s.paymentHours * HOUR_MS) },
          ...none('PAYMENT'),
        },
        select,
      }),
      this.prisma.booking.findMany({
        where: {
          status: 'CONFIRMED',
          startsOn: { gte: today, lte: addDays(today, 1) },
          ...none('DEPARTURE'),
        },
        select,
      }),
      this.prisma.booking.findMany({
        where: { status: 'IN_PROGRESS', endsOn: today, ...none('RETURN') },
        select,
      }),
    ]);
    const tagged = [
      ...response.map((booking) => ({ booking, kind: 'RESPONSE' as const })),
      ...payment.map((booking) => ({ booking, kind: 'PAYMENT' as const })),
      ...departure.map((booking) => ({ booking, kind: 'DEPARTURE' as const })),
      ...back.map((booking) => ({ booking, kind: 'RETURN' as const })),
    ];
    return tagged
      .filter(({ booking, kind }) => reminderDue(kind, booking, s, now))
      .map(({ booking, kind }) => ({ id: booking.id, kind }));
  }

  async send(bookingId: string, kind: BookingReminderKind, now = new Date()): Promise<boolean> {
    const notificationIds = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: reminderInclude,
      });
      if (!booking || !reminderDue(kind, booking, this.settings, now)) return [];
      const { count } = await tx.bookingReminder.createMany({
        data: [{ bookingId, kind, sentAt: now }],
        skipDuplicates: true,
      });
      if (count === 0) return [];
      const messages = await this.messages(tx, booking, kind);
      const ids: string[] = [];
      for (const message of messages) {
        const notification = await this.notifications.record({ ...message, type: TYPE[kind] }, tx);
        ids.push(notification.id);
      }
      return ids;
    });
    for (const id of notificationIds) await this.notifications.scheduleEmail(id);
    return notificationIds.length > 0;
  }

  private async messages(
    tx: Prisma.TransactionClient,
    booking: ReminderBookingRow,
    kind: BookingReminderKind,
  ): Promise<Message[]> {
    const vehicle = `${booking.vehicle.make} ${booking.vehicle.model}`;
    const renter = shortName(booking.renter);
    const owner = booking.agency
      ? booking.agency.name
      : booking.ownerUser
        ? shortName(booking.ownerUser)
        : 'le loueur';
    const place = `${booking.vehicle.district}, ${booking.vehicle.city.name}`;
    const managers = await bookingManagers(tx, booking);
    const toManagers = (title: string, body: string, link: string) =>
      managers.map((userId) => ({ userId, title, body, link }));
    const renterLink = `/compte/reservations/${booking.id}`;
    const managerLink = `/compte/demandes/${booking.id}`;

    switch (kind) {
      case 'RESPONSE':
        return toManagers(
          `Demande en attente : plus que ${this.settings.responseHours} h pour répondre`,
          `${renter} attend votre réponse pour la ${vehicle} ${period(booking)}. Sans réponse avant le ${deadlineFormat.format(booking.respondBy)}, la demande expire.`,
          managerLink,
        );
      case 'PAYMENT':
        return [
          {
            userId: booking.renterId,
            title: `Paiement attendu avant ${timeFormat.format(booking.payBy!)}`,
            body: `Payez votre réservation de la ${vehicle} ${period(booking)} avant le ${deadlineFormat.format(booking.payBy!)} : sans paiement, elle expire et les dates sont libérées.`,
            link: renterLink,
          },
        ];
      case 'DEPARTURE': {
        const noDriver =
          booking.withDriver && !booking.driverId
            ? ' Aucun chauffeur affecté : affectez-en un avant le départ.'
            : '';
        return [
          {
            userId: booking.renterId,
            title: 'Votre location commence demain',
            body: `Remise de la ${vehicle} demain à ${place}, avec ${owner}. Le numéro du loueur est sur votre réservation ; faites ensemble l’état des lieux de départ avant de prendre la route.`,
            link: renterLink,
          },
          ...toManagers(
            'Remise du véhicule demain',
            `${renter} prend la ${vehicle} demain (${booking.reference}). Faites l’état des lieux de départ ensemble avant la remise des clés.${noDriver}`,
            `${managerLink}/etat-des-lieux/depart`,
          ),
          ...(booking.driverId && !managers.includes(booking.driverId)
            ? [
                {
                  userId: booking.driverId,
                  title: 'Remise du véhicule demain',
                  body: `Mission ${booking.reference} : remise de la ${vehicle} à ${renter} demain à ${place}.`,
                  link: `/compte/missions/${booking.id}`,
                },
              ]
            : []),
        ];
      }
      case 'RETURN':
        return [
          {
            userId: booking.renterId,
            title: 'Dernier jour de location',
            body: `Rendez la ${vehicle} aujourd’hui à ${owner} et faites ensemble l’état des lieux de retour.`,
            link: `${renterLink}/etat-des-lieux/retour`,
          },
          ...toManagers(
            'Dernier jour de location',
            `${renter} rend la ${vehicle} aujourd’hui (${booking.reference}) : faites l’état des lieux de retour à la remise des clés.`,
            `${managerLink}/etat-des-lieux/retour`,
          ),
        ];
    }
  }
}
