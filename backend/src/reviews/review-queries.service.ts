import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { shortName } from '../bookings/booking-messages.js';
import type { Env } from '../config/env.schema.js';
import { bookingPartyOf } from '../contracts/booking-party.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { VISIBLE } from '../vehicles/listings.service.js';
import { REVIEW_POLICY, type ReviewSettings, reviewSettings } from './review-rules.js';
import { ratingOf, type RatingSubject } from './review-stats.js';
import type { MyReviewsQuery, ReviewPage } from './reviews.schemas.js';
import { ownerNameOf, toReviewView } from './reviews.service.js';

// Avis montrés : publiés et non masqués (CU-AVI-02).
export const SHOWN = {
  publishedAt: { not: null },
  hiddenAt: null,
} satisfies Prisma.ReviewWhereInput;

const people = { select: { firstName: true, lastName: true } } as const;

const listInclude = {
  booking: {
    select: {
      id: true,
      startsOn: true,
      vehicle: { select: { make: true, model: true } },
      renter: people,
      ownerUser: people,
      agency: { select: { name: true } },
    },
  },
} satisfies Prisma.ReviewInclude;

// Lecture des avis publiés : fiche d'une annonce, profil public, profil d'un locataire pour ses loueurs,
// et avis du compte. L'écriture et la publication sont dans ReviewsService.
@Injectable()
export class ReviewQueriesService {
  readonly settings: ReviewSettings;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.settings = reviewSettings(config);
  }

  async ofListing(listingId: string, page: number, viewer: AuthenticatedUser | null) {
    const listing = await this.prisma.vehicle.count({ where: { ...VISIBLE, id: listingId } });
    if (listing === 0) throw new NotFoundException('Annonce introuvable.');
    return this.page('vehicle', listingId, { vehicleId: listingId }, page, viewer);
  }

  ofOwner(userId: string, page: number, viewer: AuthenticatedUser | null) {
    return this.page('owner', userId, { ownerUserId: userId }, page, viewer);
  }

  ofAgency(agencyId: string, page: number, viewer: AuthenticatedUser | null) {
    return this.page('agency', agencyId, { agencyId }, page, viewer);
  }

  // Avis des loueurs sur le locataire d'une demande reçue : réservés aux gestionnaires de la demande.
  async ofRenter(user: AuthenticatedUser, bookingId: string, page: number) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: { renterId: true, ownerUserId: true, agencyId: true, driverId: true },
    });
    if (!booking || (await bookingPartyOf(this.prisma, user.id, booking)) !== 'MANAGER') {
      throw new NotFoundException('Réservation introuvable.');
    }
    return this.page('renter', booking.renterId, { renterId: booking.renterId }, page, user);
  }

  async mine(user: AuthenticatedUser, query: MyReviewsQuery) {
    const managed = await this.prisma.agencyMember.findMany({
      where: { userId: user.id, role: { in: ['OWNER', 'MANAGER'] } },
      select: { agencyId: true },
    });
    const where: Prisma.ReviewWhereInput =
      query.direction === 'written'
        ? { authorId: user.id }
        : {
            ...SHOWN,
            OR: [
              { side: 'OWNER', booking: { renterId: user.id } },
              { side: 'RENTER', booking: { ownerUserId: user.id } },
              {
                side: 'RENTER',
                booking: { agencyId: { in: managed.map(({ agencyId }) => agencyId) } },
              },
            ],
          };
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * REVIEW_POLICY.pageSize,
        take: REVIEW_POLICY.pageSize,
        include: listInclude,
      }),
      this.prisma.review.count({ where }),
    ]);
    const reported = await this.reportedBy(
      user.id,
      rows.map(({ id }) => id),
    );
    return {
      data: rows.map((review) => ({
        ...toReviewView(review, review.booking, reported.has(review.id)),
        bookingId: review.booking.id,
        vehicle: `${review.booking.vehicle.make} ${review.booking.vehicle.model}`,
        subject:
          review.side === 'RENTER' ? ownerNameOf(review.booking) : shortName(review.booking.renter),
        hidden: review.hiddenAt !== null,
      })),
      page: query.page,
      pageSize: REVIEW_POLICY.pageSize,
      total,
    };
  }

  private async page(
    subject: RatingSubject,
    id: string,
    booking: Prisma.BookingWhereInput,
    page: number,
    viewer: AuthenticatedUser | null,
  ): Promise<ReviewPage> {
    const where: Prisma.ReviewWhereInput = {
      ...SHOWN,
      side: subject === 'renter' ? 'OWNER' : 'RENTER',
      booking,
    };
    const [rating, rows] = await Promise.all([
      ratingOf(this.prisma, subject, id, this.settings.minForAverage),
      this.prisma.review.findMany({
        where,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * REVIEW_POLICY.pageSize,
        take: REVIEW_POLICY.pageSize,
        include: listInclude,
      }),
    ]);
    const reported = viewer
      ? await this.reportedBy(
          viewer.id,
          rows.map(({ id: reviewId }) => reviewId),
        )
      : new Set<string>();
    return {
      rating,
      data: rows.map((review) => toReviewView(review, review.booking, reported.has(review.id))),
      page,
      pageSize: REVIEW_POLICY.pageSize,
      total: rating.count,
    };
  }

  private async reportedBy(userId: string, reviewIds: string[]): Promise<Set<string>> {
    if (reviewIds.length === 0) return new Set();
    const reports = await this.prisma.reviewReport.findMany({
      where: { reporterId: userId, reviewId: { in: reviewIds } },
      select: { reviewId: true },
    });
    return new Set(reports.map(({ reviewId }) => reviewId));
  }
}
