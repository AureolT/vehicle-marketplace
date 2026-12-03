import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { bookingManagers, deadlineFormat, formatFcfa } from '../bookings/booking-messages.js';
import type { Env } from '../config/env.schema.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PaymentJobs } from '../payments/payment-jobs.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type InspectionSettings,
  inspectionSettings,
  reminderBefore,
  reminderDue,
  returnDeadline,
} from './inspection-rules.js';
import {
  ReturnSettlementService,
  type Settlement,
  settlementBookingInclude,
} from './return-settlement.service.js';

export const INSPECTION_DEADLINES_POLICY = { batchSize: 200 } as const;

const DAY_MS = 24 * 3600 * 1000;

const renterLink = (bookingId: string) => `/compte/reservations/${bookingId}/etat-des-lieux/retour`;
const managerLink = (bookingId: string) => `/compte/demandes/${bookingId}/etat-des-lieux/retour`;

// Délais de l'état des lieux de retour (CU-EDL-02, variantes C et D) : rappel au locataire puis
// acceptation tacite ; rappel au loueur puis clôture avec la caution rendue. Chaque délai est programmé
// à l'heure exacte dans la file `payments` ; le balayage de la file rattrape ceux qui auraient été
// manqués. Tout se décide sous le verrou de la réservation : un délai et une réponse simultanés ne
// produisent qu'un résultat.
@Injectable()
export class InspectionDeadlinesService implements OnModuleInit {
  private readonly logger = new Logger(InspectionDeadlinesService.name);
  readonly settings: InspectionSettings;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: PaymentJobs,
    private readonly notifications: NotificationsService,
    private readonly settlement: ReturnSettlementService,
    config: ConfigService<Env, true>,
  ) {
    this.settings = inspectionSettings(config);
  }

  onModuleInit(): void {
    this.jobs.handle('inspection-deadline', async ({ bookingId }) => {
      await this.process(bookingId);
    });
    this.jobs.handle('sweep', async () => {
      await this.sweep();
    });
  }

  // Rappel 24 h avant le délai, puis le délai lui-même.
  async schedule(bookingId: string, deadline: Date, now = new Date()): Promise<void> {
    for (const at of [reminderBefore(deadline, now), deadline]) {
      await this.jobs.add(
        'inspection-deadline',
        { bookingId },
        {
          delayMs: at.getTime() - now.getTime() + 1000,
          jobId: `inspection-${bookingId}-${at.getTime()}`,
        },
      );
    }
  }

  async sweep(now = new Date()): Promise<number> {
    const soon = new Date(now.getTime() + DAY_MS);
    const [answers, returns] = await Promise.all([
      this.prisma.inspection.findMany({
        where: {
          kind: 'RETURN',
          status: 'SUBMITTED',
          respondBy: { lte: soon },
          booking: { status: 'IN_PROGRESS' },
        },
        orderBy: { respondBy: 'asc' },
        take: INSPECTION_DEADLINES_POLICY.batchSize,
        select: { bookingId: true },
      }),
      // Le délai du retour tombe au plus tôt un jour après la fin : présélection large, tri ensuite.
      this.prisma.booking.findMany({
        where: {
          status: 'IN_PROGRESS',
          endsOn: { lte: now },
          inspections: { none: { kind: 'RETURN', status: 'SUBMITTED' } },
        },
        orderBy: { endsOn: 'asc' },
        take: INSPECTION_DEADLINES_POLICY.batchSize,
        select: { id: true },
      }),
    ]);
    let done = 0;
    for (const bookingId of [
      ...answers.map((row) => row.bookingId),
      ...returns.map((row) => row.id),
    ]) {
      try {
        if (await this.process(bookingId, now)) done++;
      } catch (error) {
        this.logger.error(`Délai de ${bookingId} en échec : ${(error as Error).message}`);
      }
    }
    return done;
  }

  // Applique ce qui est dû pour une réservation en cours ; renvoie vrai si quelque chose a été fait.
  async process(bookingId: string, now = new Date()): Promise<boolean> {
    let settled = null as Settlement | null;
    const notificationIds = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: settlementBookingInclude,
      });
      if (booking?.status !== 'IN_PROGRESS') return [];
      const inspection = await tx.inspection.findUnique({
        where: { bookingId_kind: { bookingId, kind: 'RETURN' } },
      });
      if (inspection?.status === 'SUBMITTED') {
        const respondBy = inspection.respondBy!;
        if (respondBy <= now) {
          settled = await this.settlement.settle(tx, booking, {
            outcome: 'TACIT',
            inspection,
            actorId: null,
            now,
          });
          return [];
        }
        if (!reminderDue(respondBy, now)) return [];
        return this.remind(tx, {
          userId: booking.renterId,
          type: 'RETURN_RESPONSE_REMINDER',
          title: 'État des lieux de retour à examiner',
          body: `Il vous reste jusqu’au ${deadlineFormat.format(respondBy)} pour répondre à l’état des lieux de retour de la ${booking.vehicle.make} ${booking.vehicle.model}. Sans réponse, il sera accepté${inspection.retentionAmount > 0 ? `, avec la retenue de ${formatFcfa(inspection.retentionAmount)}` : ''}.`,
          link: renterLink(bookingId),
          since: inspection.submittedAt!,
        });
      }
      const deadline = returnDeadline(booking.endsOn, this.settings);
      if (deadline <= now) {
        settled = await this.settlement.settle(tx, booking, {
          outcome: 'NO_RETURN',
          inspection,
          actorId: null,
          now,
        });
        return [];
      }
      if (!reminderDue(deadline, now)) return [];
      const managers = await bookingManagers(tx, booking);
      const ids: string[] = [];
      for (const userId of managers) {
        ids.push(
          ...(await this.remind(tx, {
            userId,
            type: 'RETURN_INSPECTION_REMINDER',
            title: 'État des lieux de retour à faire',
            body: `Faites l’état des lieux de retour de la ${booking.vehicle.make} ${booking.vehicle.model} avant le ${deadlineFormat.format(deadline)}. Ensuite, la location sera close et la caution rendue en totalité au locataire.`,
            link: managerLink(bookingId),
            since: booking.startedAt ?? booking.createdAt,
          })),
        );
      }
      return ids;
    });
    await Promise.all(notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    if (settled) await this.settlement.afterCommit(settled, null);
    return settled !== null || notificationIds.length > 0;
  }

  // Un seul rappel par délai : rien s'il en existe déjà un depuis `since`.
  private async remind(
    tx: Prisma.TransactionClient,
    reminder: {
      userId: string;
      type: 'RETURN_RESPONSE_REMINDER' | 'RETURN_INSPECTION_REMINDER';
      title: string;
      body: string;
      link: string;
      since: Date;
    },
  ): Promise<string[]> {
    const { since, ...data } = reminder;
    const sent = await tx.notification.count({
      where: { userId: data.userId, type: data.type, link: data.link, createdAt: { gte: since } },
    });
    if (sent > 0) return [];
    const notification = await this.notifications.record(data, tx);
    return [notification.id];
  }
}
