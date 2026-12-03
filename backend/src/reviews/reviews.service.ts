import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { bookingManagers, deadlineFormat, shortName } from '../bookings/booking-messages.js';
import { REVIEW_ALREADY_SENT, REVIEW_CLOSED, REVIEW_NOT_OPEN } from '../common/http/error-codes.js';
import type { Env } from '../config/env.schema.js';
import { bookingPartyOf } from '../contracts/booking-party.js';
import type { Prisma, Review, ReviewSide } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PaymentJobs } from '../payments/payment-jobs.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  REVIEW_POLICY,
  reviewDeadline,
  reviewReminderAt,
  type ReviewSettings,
  reviewSettings,
} from './review-rules.js';
import type { BookingReviews, NewReview, ReviewView } from './reviews.schemas.js';

export const reviewBookingInclude = {
  vehicle: { select: { make: true, model: true } },
  renter: { select: { firstName: true, lastName: true } },
  ownerUser: { select: { firstName: true, lastName: true } },
  agency: { select: { name: true } },
  reviews: true,
} satisfies Prisma.BookingInclude;

export type ReviewBooking = Prisma.BookingGetPayload<{ include: typeof reviewBookingInclude }>;

const otherSide = (side: ReviewSide): ReviewSide => (side === 'RENTER' ? 'OWNER' : 'RENTER');

export const reviewLink = (bookingId: string, side: ReviewSide) =>
  side === 'RENTER'
    ? `/compte/reservations/${bookingId}/avis`
    : `/compte/demandes/${bookingId}/avis`;

// Nom montré pour le loueur : l'agence, ou le prénom et l'initiale du propriétaire.
export const ownerNameOf = (booking: Pick<ReviewBooking, 'agency' | 'ownerUser'>) =>
  booking.agency
    ? booking.agency.name
    : booking.ownerUser
      ? shortName(booking.ownerUser)
      : 'Le loueur';

export const authorOf = (
  booking: Pick<ReviewBooking, 'agency' | 'ownerUser' | 'renter'>,
  side: ReviewSide,
) => (side === 'RENTER' ? shortName(booking.renter) : ownerNameOf(booking));

// Avis tel qu'il est montré : un passage masqué par l'opératrice remplace le commentaire.
export function toReviewView(
  review: Review,
  booking: Pick<ReviewBooking, 'agency' | 'ownerUser' | 'renter' | 'startsOn'>,
  reportedByMe = false,
): ReviewView {
  return {
    id: review.id,
    side: review.side,
    author: authorOf(booking, review.side),
    period: booking.startsOn.toISOString().slice(0, 7),
    rating: review.rating,
    vehicleRating: review.vehicleRating,
    punctualityRating: review.punctualityRating,
    communicationRating: review.communicationRating,
    comment: review.moderatedComment ?? review.comment,
    publishedAt: review.publishedAt?.toISOString() ?? null,
    createdAt: review.createdAt.toISOString(),
    reportedByMe,
  };
}

const visible = (review: Review | undefined) =>
  review?.publishedAt && !review.hiddenAt ? review : undefined;

// Avis croisés (CU-AVI-01) : écrits par les deux parties d'une location terminée, publiés ensemble à
// l'envoi du second, ou seuls à la fin du délai. Tout se décide sous le verrou de la réservation : un
// envoi et la fin du délai simultanés ne publient qu'une fois. Les délais passent par la file `payments`
// (rappel au 7e jour, publication au 14e), rattrapés par son balayage.
@Injectable()
export class ReviewsService implements OnModuleInit {
  private readonly logger = new Logger(ReviewsService.name);
  readonly settings: ReviewSettings;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: PaymentJobs,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    config: ConfigService<Env, true>,
  ) {
    this.settings = reviewSettings(config);
  }

  onModuleInit(): void {
    this.jobs.handle('review-deadline', async ({ bookingId }) => {
      await this.process(bookingId);
    });
    this.jobs.handle('sweep', async () => {
      await this.sweep();
    });
  }

  async state(
    user: AuthenticatedUser,
    bookingId: string,
    now = new Date(),
  ): Promise<BookingReviews> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: reviewBookingInclude,
    });
    const side = booking && (await this.sideOf(user.id, booking));
    if (!booking || !side) throw new NotFoundException('Réservation introuvable.');
    const theirs = visible(booking.reviews.find((review) => review.side === otherSide(side)));
    const reported =
      theirs !== undefined &&
      (await this.prisma.reviewReport.count({
        where: { reviewId: theirs.id, reporterId: user.id },
      })) > 0;
    return this.view(booking, side, now, reported);
  }

  async submit(
    user: AuthenticatedUser,
    bookingId: string,
    input: NewReview,
    context: RequestContext,
    now = new Date(),
  ): Promise<BookingReviews> {
    const result = await this.prisma.$transaction(async (tx) => {
      const booking = await this.lock(tx, bookingId);
      const side = booking && (await this.sideOf(user.id, booking));
      if (!booking || !side) throw new NotFoundException('Réservation introuvable.');
      if (booking.status !== 'COMPLETED' || !booking.startedAt || !booking.completedAt) {
        throw new ConflictException({
          message: 'L’avis s’écrit une fois la location terminée.',
          code: REVIEW_NOT_OPEN,
        });
      }
      if (now >= reviewDeadline(booking.completedAt, this.settings)) {
        throw new ConflictException({
          message: 'Le délai pour laisser un avis est passé.',
          code: REVIEW_CLOSED,
        });
      }
      if (booking.reviews.some((review) => review.side === side)) {
        throw new ConflictException({
          message: 'Un avis a déjà été envoyé pour cette location.',
          code: REVIEW_ALREADY_SENT,
        });
      }
      const review = await tx.review.create({
        data: {
          bookingId,
          side,
          authorId: user.id,
          rating: input.rating,
          vehicleRating: input.vehicleRating,
          punctualityRating: input.punctualityRating,
          communicationRating: input.communicationRating,
          comment: input.comment || null,
        },
      });
      const other = booking.reviews.find((item) => item.side === otherSide(side));
      let notificationIds: string[] = [];
      if (other && !other.publishedAt) {
        await tx.review.updateMany({
          where: { id: { in: [review.id, other.id] } },
          data: { publishedAt: now },
        });
        notificationIds = await this.publicationNotices(tx, booking, null);
      }
      return { side, review, notificationIds };
    });
    await this.afterCommit(result.notificationIds);
    await this.audit.record({
      action: 'review.submitted',
      actorId: user.id,
      targetType: 'booking',
      targetId: bookingId,
      ...context,
      metadata: { side: result.side, rating: result.review.rating },
    });
    if (result.notificationIds.length > 0) await this.auditPublished(bookingId, 2, true);
    return this.state(user, bookingId, now);
  }

  // À la fin de la location (dans la transaction qui la termine) : invitation des deux parties.
  async invite(
    tx: Prisma.TransactionClient,
    bookingId: string,
    completedAt: Date,
  ): Promise<string[]> {
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: reviewBookingInclude,
    });
    const vehicle = `${booking.vehicle.make} ${booking.vehicle.model}`;
    const until = deadlineFormat.format(reviewDeadline(completedAt, this.settings));
    const owner = ownerNameOf(booking);
    const renter = shortName(booking.renter);
    const ids = await this.notifyBothSides(tx, booking, 'REVIEW_INVITATION', {
      RENTER: {
        title: 'Comment s’est passée votre location ?',
        body: `Notez ${owner} et la ${vehicle} avant le ${until}. Votre avis sera publié en même temps que celui de ${owner}, ou à cette date.`,
      },
      OWNER: {
        title: 'Comment s’est passée la location ?',
        body: `Notez ${renter}, qui a loué la ${vehicle}, avant le ${until}. Votre avis sera publié en même temps que le sien, ou à cette date.`,
      },
    });
    return ids;
  }

  // Après la validation de la transaction qui termine la location.
  async schedule(bookingId: string, completedAt: Date, now = new Date()): Promise<void> {
    for (const at of [
      reviewReminderAt(completedAt, this.settings),
      reviewDeadline(completedAt, this.settings),
    ]) {
      await this.jobs.add(
        'review-deadline',
        { bookingId },
        {
          delayMs: at.getTime() - now.getTime() + 1000,
          jobId: `review-${bookingId}-${at.getTime()}`,
        },
      );
    }
  }

  async sweep(now = new Date()): Promise<number> {
    const day = 24 * 3600 * 1000;
    const deadlineReached = new Date(now.getTime() - this.settings.windowDays * day);
    const reminderReached = new Date(now.getTime() - this.settings.reminderDays * day);
    const missing = (side: ReviewSide, kind: 'REVIEW_RENTER' | 'REVIEW_OWNER') => ({
      reviews: { none: { side } },
      reminders: { none: { kind } },
    });
    const rows = await this.prisma.booking.findMany({
      where: {
        status: 'COMPLETED',
        startedAt: { not: null },
        OR: [
          { completedAt: { lte: deadlineReached }, reviews: { some: { publishedAt: null } } },
          {
            completedAt: { lte: reminderReached, gt: deadlineReached },
            OR: [missing('RENTER', 'REVIEW_RENTER'), missing('OWNER', 'REVIEW_OWNER')],
          },
        ],
      },
      orderBy: { completedAt: 'asc' },
      take: REVIEW_POLICY.batchSize,
      select: { id: true },
    });
    let done = 0;
    for (const { id } of rows) {
      try {
        if (await this.process(id, now)) done++;
      } catch (error) {
        this.logger.error(`Délai des avis de ${id} en échec : ${(error as Error).message}`);
      }
    }
    return done;
  }

  // Rappel au 7e jour à qui n'a pas écrit ; publication des avis seuls à la fin du délai.
  async process(bookingId: string, now = new Date()): Promise<boolean> {
    const result = await this.prisma.$transaction(async (tx) => {
      const booking = await this.lock(tx, bookingId);
      if (booking?.status !== 'COMPLETED' || !booking.completedAt || !booking.startedAt) {
        return { notificationIds: [] as string[], published: 0 };
      }
      const deadline = reviewDeadline(booking.completedAt, this.settings);
      if (now >= deadline) {
        const pending = booking.reviews.filter((review) => !review.publishedAt);
        if (pending.length === 0) return { notificationIds: [], published: 0 };
        await tx.review.updateMany({
          where: { id: { in: pending.map((review) => review.id) } },
          data: { publishedAt: now },
        });
        const ids: string[] = [];
        for (const review of pending) {
          ids.push(...(await this.publicationNotices(tx, booking, review.side)));
        }
        return { notificationIds: ids, published: pending.length };
      }
      if (now < reviewReminderAt(booking.completedAt, this.settings)) {
        return { notificationIds: [], published: 0 };
      }
      const ids: string[] = [];
      const until = deadlineFormat.format(deadline);
      for (const side of ['RENTER', 'OWNER'] as const) {
        if (booking.reviews.some((review) => review.side === side)) continue;
        const { count } = await tx.bookingReminder.createMany({
          data: [{ bookingId, kind: side === 'RENTER' ? 'REVIEW_RENTER' : 'REVIEW_OWNER' }],
          skipDuplicates: true,
        });
        if (count === 0) continue;
        const subject = side === 'RENTER' ? ownerNameOf(booking) : shortName(booking.renter);
        ids.push(
          ...(await this.notifySide(tx, booking, side, 'REVIEW_REMINDER', {
            title: 'Votre avis est attendu',
            body: `Il vous reste jusqu’au ${until} pour noter ${subject} (location de la ${booking.vehicle.make} ${booking.vehicle.model}). Ensuite, ce ne sera plus possible.`,
          })),
        );
      }
      return { notificationIds: ids, published: 0 };
    });
    await this.afterCommit(result.notificationIds);
    if (result.published > 0) await this.auditPublished(bookingId, result.published, false);
    return result.notificationIds.length > 0 || result.published > 0;
  }

  private view(
    booking: ReviewBooking,
    side: ReviewSide,
    now: Date,
    theirsReported: boolean,
  ): BookingReviews {
    const mine = booking.reviews.find((review) => review.side === side);
    const theirs = visible(booking.reviews.find((review) => review.side === otherSide(side)));
    const writeBy =
      booking.status === 'COMPLETED' && booking.startedAt && booking.completedAt
        ? reviewDeadline(booking.completedAt, this.settings)
        : null;
    return {
      side,
      subject: side === 'RENTER' ? ownerNameOf(booking) : shortName(booking.renter),
      bookingStatus: booking.status,
      writable: !mine && writeBy !== null && now < writeBy,
      writeBy: writeBy?.toISOString() ?? null,
      mine: mine ? toReviewView(mine, booking) : null,
      theirs: theirs ? toReviewView(theirs, booking, theirsReported) : null,
    };
  }

  // Le chauffeur n'écrit pas d'avis et ne voit pas ceux de la réservation.
  private async sideOf(userId: string, booking: ReviewBooking): Promise<ReviewSide | null> {
    const party = await bookingPartyOf(this.prisma, userId, booking);
    if (party === 'RENTER') return 'RENTER';
    if (party === 'MANAGER') return 'OWNER';
    return null;
  }

  private async lock(tx: Prisma.TransactionClient, bookingId: string) {
    await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
    return tx.booking.findUnique({ where: { id: bookingId }, include: reviewBookingInclude });
  }

  // `alone` : le côté dont l'avis est publié seul à la fin du délai ; null : les deux ensemble.
  private publicationNotices(
    tx: Prisma.TransactionClient,
    booking: ReviewBooking,
    alone: ReviewSide | null,
  ): Promise<string[]> {
    const vehicle = `${booking.vehicle.make} ${booking.vehicle.model}`;
    const owner = ownerNameOf(booking);
    const renter = shortName(booking.renter);
    if (alone === null) {
      return this.notifyBothSides(tx, booking, 'REVIEW_PUBLISHED', {
        RENTER: {
          title: 'Les avis sont publiés',
          body: `Votre avis et celui de ${owner} sur la location de la ${vehicle} sont en ligne : lisez ce que ${owner} a écrit sur vous.`,
        },
        OWNER: {
          title: 'Les avis sont publiés',
          body: `Votre avis et celui de ${renter} sur la location de la ${vehicle} sont en ligne : lisez ce que ${renter} a écrit sur vous.`,
        },
      });
    }
    const author = alone === 'RENTER' ? renter : owner;
    const absent = alone === 'RENTER' ? owner : renter;
    return this.notifyBothSides(tx, booking, 'REVIEW_PUBLISHED', {
      [alone]: {
        title: 'Votre avis est publié',
        body: `Le délai est passé : votre avis sur la location de la ${vehicle} est en ligne. ${absent} n’a pas laissé d’avis.`,
      },
      [otherSide(alone)]: {
        title: 'Nouvel avis',
        body: `${author} a laissé un avis sur la location de la ${vehicle}.`,
      },
    } as Record<ReviewSide, { title: string; body: string }>);
  }

  private async notifyBothSides(
    tx: Prisma.TransactionClient,
    booking: ReviewBooking,
    type: 'REVIEW_INVITATION' | 'REVIEW_PUBLISHED',
    messages: Record<ReviewSide, { title: string; body: string }>,
  ): Promise<string[]> {
    return [
      ...(await this.notifySide(tx, booking, 'RENTER', type, messages.RENTER)),
      ...(await this.notifySide(tx, booking, 'OWNER', type, messages.OWNER)),
    ];
  }

  private async notifySide(
    tx: Prisma.TransactionClient,
    booking: ReviewBooking,
    side: ReviewSide,
    type: 'REVIEW_INVITATION' | 'REVIEW_PUBLISHED' | 'REVIEW_REMINDER',
    message: { title: string; body: string },
  ): Promise<string[]> {
    const recipients = side === 'RENTER' ? [booking.renterId] : await bookingManagers(tx, booking);
    const created = await Promise.all(
      recipients.map((userId) =>
        this.notifications.record(
          { userId, type, link: reviewLink(booking.id, side), ...message },
          tx,
        ),
      ),
    );
    return created.map(({ id }) => id);
  }

  private async afterCommit(notificationIds: string[]): Promise<void> {
    await Promise.all(notificationIds.map((id) => this.notifications.scheduleEmail(id)));
  }

  private auditPublished(bookingId: string, count: number, together: boolean) {
    return this.audit.record({
      action: 'review.published',
      actorId: null,
      targetType: 'booking',
      targetId: bookingId,
      metadata: { count, together },
    });
  }
}
