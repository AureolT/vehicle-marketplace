import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MANAGEMENT_ROLES } from '../agencies/agency-access.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { REVIEW_ALREADY_REPORTED, REVIEW_OWN } from '../common/http/error-codes.js';
import { bookingPartyOf } from '../contracts/booking-party.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import { SHOWN } from './review-queries.service.js';
import { REVIEW_POLICY } from './review-rules.js';
import type { NewReviewReport } from './reviews.schemas.js';

const alreadyReported = () =>
  new ConflictException({
    message: 'Vous avez déjà signalé cet avis.',
    code: REVIEW_ALREADY_REPORTED,
  });

// Signalement d'un avis (CU-AVI-03) : il ne masque rien, l'opératrice décide (phase 9).
@Injectable()
export class ReviewReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimiter: RateLimiter,
    private readonly audit: AuditService,
  ) {}

  async report(
    user: AuthenticatedUser,
    reviewId: string,
    input: NewReviewReport,
    context: RequestContext,
  ) {
    const review = await this.prisma.review.findFirst({
      where: { ...SHOWN, id: reviewId },
      select: {
        id: true,
        side: true,
        booking: {
          select: { renterId: true, ownerUserId: true, agencyId: true, driverId: true },
        },
      },
    });
    if (!review || !(await this.canSee(user.id, review.side, review.booking))) {
      throw new NotFoundException('Avis introuvable.');
    }
    const party = await bookingPartyOf(this.prisma, user.id, review.booking);
    if ((review.side === 'RENTER' ? 'RENTER' : 'MANAGER') === party) {
      throw new ConflictException({
        message: 'Vous ne pouvez pas signaler votre propre avis.',
        code: REVIEW_OWN,
      });
    }
    const existing = await this.prisma.reviewReport.count({
      where: { reviewId, reporterId: user.id },
    });
    if (existing > 0) throw alreadyReported();
    const { allowed, retryAfterSeconds } = await this.rateLimiter.consume(
      `review-report:${user.id}`,
      REVIEW_POLICY.reportsPerHour,
      3600,
    );
    if (!allowed) {
      throw new HttpException(
        `Trop de signalements. Réessayez dans ${Math.ceil(retryAfterSeconds / 60)} min.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    try {
      const report = await this.prisma.reviewReport.create({
        data: {
          reviewId,
          reporterId: user.id,
          reason: input.reason,
          comment: input.comment || null,
        },
      });
      await this.audit.record({
        action: 'review.reported',
        actorId: user.id,
        targetType: 'review',
        targetId: reviewId,
        ...context,
        metadata: { reason: input.reason },
      });
      return {
        id: report.id,
        reviewId,
        reason: report.reason,
        createdAt: report.createdAt.toISOString(),
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw alreadyReported();
      }
      throw error;
    }
  }

  // Avis sur un loueur : public. Avis sur un locataire : le locataire, et les loueurs qui ont reçu une
  // demande de sa part.
  private async canSee(
    userId: string,
    side: 'RENTER' | 'OWNER',
    booking: { renterId: string },
  ): Promise<boolean> {
    if (side === 'RENTER' || booking.renterId === userId) return true;
    const received = await this.prisma.booking.count({
      where: {
        renterId: booking.renterId,
        OR: [
          { ownerUserId: userId },
          { agency: { members: { some: { userId, role: { in: MANAGEMENT_ROLES } } } } },
        ],
      },
    });
    return received > 0;
  }
}
