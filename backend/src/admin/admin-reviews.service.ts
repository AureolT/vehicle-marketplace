import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { bookingManagers, shortName } from '../bookings/booking-messages.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownerNameOf, reviewLink } from '../reviews/reviews.service.js';
import type {
  AdminReviewQuery,
  ModerateReviewInput,
  RestoreReviewInput,
} from './admin-reviews.schemas.js';

export const MODERATION_MARK = '[passage retiré par la modération]';
const PAGE_SIZE = 20;

const REPORT_LABELS = {
  ABUSIVE: 'Propos injurieux',
  PERSONAL_DATA: 'Données personnelles',
  OFF_TOPIC: 'Hors sujet',
  FAKE: 'Faux avis',
} as const;

const people = { select: { firstName: true, lastName: true } } as const;
const reviewInclude = {
  booking: {
    select: {
      id: true,
      reference: true,
      renterId: true,
      ownerUserId: true,
      agencyId: true,
      startsOn: true,
      endsOn: true,
      vehicle: { select: { make: true, model: true } },
      renter: people,
      ownerUser: people,
      agency: { select: { name: true } },
      disputes: { select: { id: true, reference: true, status: true } },
    },
  },
  author: people,
  reports: { orderBy: { createdAt: 'asc' }, include: { reporter: people } },
} satisfies Prisma.ReviewInclude;
type ReviewRow = Prisma.ReviewGetPayload<{ include: typeof reviewInclude }>;

// Avis signalés (CU-ADM-02) : conserver, masquer un passage ou masquer l'avis ; tous les signalements
// ouverts sont clos ensemble. Un avis n'est jamais masqué parce qu'il est négatif.
@Injectable()
export class AdminReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async list(query: AdminReviewQuery) {
    const where: Prisma.ReviewWhereInput =
      query.state === 'reported'
        ? { reports: { some: { resolvedAt: null } } }
        : { hiddenAt: { not: null } };
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({ where, include: reviewInclude }),
      this.prisma.review.count({ where }),
    ]);
    // Le plus ancien signalement ouvert en tête ; les avis masqués, du plus récent au plus ancien.
    const key = (row: ReviewRow) =>
      query.state === 'reported'
        ? (row.reports.find((report) => !report.resolvedAt)?.createdAt.getTime() ?? 0)
        : -(row.hiddenAt?.getTime() ?? 0);
    const page = rows
      .sort((a, b) => key(a) - key(b))
      .slice((query.page - 1) * PAGE_SIZE, query.page * PAGE_SIZE);
    return {
      data: page.map((row) => this.toView(row)),
      page: query.page,
      pageSize: PAGE_SIZE,
      total,
    };
  }

  async moderate(
    admin: AuthenticatedUser,
    reviewId: string,
    input: ModerateReviewInput,
    context: RequestContext,
  ) {
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM reviews WHERE id = ${reviewId}::uuid FOR UPDATE`;
      const review = await tx.review.findUnique({
        where: { id: reviewId },
        include: reviewInclude,
      });
      if (!review) throw new NotFoundException('Avis introuvable.');
      const open = review.reports.filter((report) => !report.resolvedAt);
      if (open.length === 0) {
        throw new ConflictException('Cet avis n’a plus de signalement à traiter.');
      }
      let moderatedComment = review.moderatedComment;
      if (input.action === 'MASK_PASSAGE') {
        const shown = review.moderatedComment ?? review.comment ?? '';
        const passage = input.passage!.trim();
        if (!passage || !shown.includes(passage)) {
          throw new BadRequestException(['passage: absent du commentaire de l’avis']);
        }
        moderatedComment = shown.split(passage).join(MODERATION_MARK);
      }
      await tx.review.update({
        where: { id: reviewId },
        data: {
          moderatedComment,
          ...(input.action === 'HIDE' ? { hiddenAt: now } : {}),
        },
      });
      await tx.reviewReport.updateMany({
        where: { reviewId, resolvedAt: null },
        data: { resolvedAt: now },
      });
      const notificationIds: string[] = [];
      if (input.action !== 'KEEP') {
        const body =
          input.action === 'HIDE'
            ? `Un avis sur la location de la ${this.vehicle(review)} a été masqué par la modération de Dohoun : il n’apparaît plus et ne compte plus dans les notes.`
            : `Un passage d’un avis sur la location de la ${this.vehicle(review)} a été retiré par la modération de Dohoun. Les notes ne changent pas.`;
        notificationIds.push(
          ...(await this.notifyParties(tx, review, {
            title: input.action === 'HIDE' ? 'Avis masqué' : 'Avis modéré',
            body,
          })),
        );
      }
      const reporters = [...new Set(open.map((report) => report.reporterId))];
      for (const userId of reporters) {
        const notification = await this.notifications.record(
          {
            userId,
            type: 'REVIEW_REPORT_CLOSED',
            title: 'Signalement examiné',
            body: `Votre signalement d’un avis sur la location de la ${this.vehicle(review)} a été examiné. ${
              input.action === 'KEEP'
                ? 'L’avis respecte les règles et reste publié.'
                : input.action === 'HIDE'
                  ? 'L’avis a été masqué.'
                  : 'Le passage concerné a été retiré.'
            }`,
            link: '/compte/avis',
          },
          tx,
        );
        notificationIds.push(notification.id);
      }
      return { notificationIds, reports: open.length };
    });
    await Promise.all(result.notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.audit.record({
      action: 'admin.review.moderated',
      actorId: admin.id,
      targetType: 'review',
      targetId: reviewId,
      ...context,
      metadata: {
        decision: input.action,
        passage: input.action === 'MASK_PASSAGE' ? input.passage : null,
        reports: result.reports,
      },
    });
    return this.view(reviewId);
  }

  async restore(
    admin: AuthenticatedUser,
    reviewId: string,
    input: RestoreReviewInput,
    context: RequestContext,
  ) {
    const notificationIds = await this.prisma.$transaction(async (tx) => {
      const review = await tx.review.findUnique({
        where: { id: reviewId },
        include: reviewInclude,
      });
      if (!review) throw new NotFoundException('Avis introuvable.');
      const { count } = await tx.review.updateMany({
        where: { id: reviewId, hiddenAt: { not: null } },
        data: { hiddenAt: null },
      });
      if (count === 0) throw new ConflictException('Cet avis n’est pas masqué.');
      return this.notifyParties(tx, review, {
        title: 'Avis rétabli',
        body: `Un avis sur la location de la ${this.vehicle(review)} a été rétabli par la modération de Dohoun : il apparaît de nouveau et compte dans les notes.`,
      });
    });
    await Promise.all(notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.audit.record({
      action: 'admin.review.restored',
      actorId: admin.id,
      targetType: 'review',
      targetId: reviewId,
      ...context,
      metadata: { reason: input.reason },
    });
    return this.view(reviewId);
  }

  private async view(reviewId: string) {
    return this.toView(
      await this.prisma.review.findUniqueOrThrow({
        where: { id: reviewId },
        include: reviewInclude,
      }),
    );
  }

  // L'auteur et la personne notée : le locataire, ou le propriétaire, ou le titulaire et les gérants.
  private async notifyParties(
    tx: Prisma.TransactionClient,
    review: ReviewRow,
    message: { title: string; body: string },
  ): Promise<string[]> {
    const subjects =
      review.side === 'RENTER'
        ? await bookingManagers(tx, review.booking)
        : [review.booking.renterId];
    const recipients = [...new Set([...(review.authorId ? [review.authorId] : []), ...subjects])];
    const ids: string[] = [];
    for (const userId of recipients) {
      const author = userId === review.authorId;
      const notification = await this.notifications.record(
        {
          userId,
          type: 'REVIEW_MODERATED',
          ...message,
          link: author ? reviewLink(review.booking.id, review.side) : '/compte/avis',
        },
        tx,
      );
      ids.push(notification.id);
    }
    return ids;
  }

  private vehicle(review: ReviewRow) {
    return `${review.booking.vehicle.make} ${review.booking.vehicle.model}`;
  }

  private toView(review: ReviewRow) {
    const booking = review.booking;
    return {
      id: review.id,
      side: review.side,
      author: review.author
        ? `${review.author.firstName} ${review.author.lastName}`
        : 'Compte supprimé',
      subject: review.side === 'RENTER' ? ownerNameOf(booking) : shortName(booking.renter),
      rating: review.rating,
      vehicleRating: review.vehicleRating,
      punctualityRating: review.punctualityRating,
      communicationRating: review.communicationRating,
      comment: review.comment,
      moderatedComment: review.moderatedComment,
      publishedAt: review.publishedAt?.toISOString() ?? null,
      hiddenAt: review.hiddenAt?.toISOString() ?? null,
      booking: {
        id: booking.id,
        reference: booking.reference,
        vehicle: `${booking.vehicle.make} ${booking.vehicle.model}`,
        startsOn: booking.startsOn.toISOString().slice(0, 10),
        endsOn: booking.endsOn.toISOString().slice(0, 10),
        disputes: booking.disputes.map((dispute) => ({
          id: dispute.id,
          reference: dispute.reference,
          status: dispute.status,
        })),
      },
      reports: review.reports.map((report) => ({
        id: report.id,
        reason: report.reason,
        reasonLabel: REPORT_LABELS[report.reason],
        comment: report.comment,
        reporter: shortName(report.reporter),
        createdAt: report.createdAt.toISOString(),
        resolvedAt: report.resolvedAt?.toISOString() ?? null,
      })),
      openReports: review.reports.filter((report) => !report.resolvedAt).length,
    };
  }
}
