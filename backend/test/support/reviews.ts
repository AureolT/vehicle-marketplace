import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { day, inDays } from './bookings.js';

const DAY_MS = 24 * 3600 * 1000;
let referenceCounter = 0;

// Location terminée il y a `endedDaysAgo` jours (départ signé), écrite directement en base : 7 jours,
// 157 500 FCFA, caution 100 000 FCFA.
export async function completedBooking(
  app: INestApplication,
  input: {
    vehicleId: string;
    renterId: string;
    ownerUserId?: string;
    agencyId?: string;
    endedDaysAgo?: number;
    status?: 'COMPLETED' | 'IN_PROGRESS';
  },
): Promise<string> {
  const prisma = app.get(PrismaService);
  const ended = input.endedDaysAgo ?? 0;
  const ago = (days: number) => new Date(Date.now() - days * DAY_MS);
  const booking = await prisma.booking.create({
    data: {
      reference: `DH-R${String(++referenceCounter).padStart(7, '0')}`,
      vehicleId: input.vehicleId,
      renterId: input.renterId,
      ownerUserId: input.ownerUserId ?? null,
      agencyId: input.agencyId ?? null,
      status: input.status ?? 'COMPLETED',
      startsOn: day(inDays(-ended - 7)),
      endsOn: day(inDays(-ended - 1)),
      days: 7,
      withDriver: false,
      dailyPrice: 25_000,
      baseAmount: 175_000,
      discountPercent: 10,
      discountAmount: 17_500,
      totalAmount: 157_500,
      depositAmount: 100_000,
      commissionRateBps: 1000,
      createdAt: ago(ended + 20),
      respondBy: ago(ended + 19),
      respondedAt: ago(ended + 19.5),
      payBy: ago(ended + 18),
      paidAt: ago(ended + 18.5),
      startedAt: ago(ended + 7),
      completedAt: input.status === 'IN_PROGRESS' ? null : ago(ended),
    },
  });
  return booking.id;
}

// Avis écrit directement en base : publié (par défaut), en attente ou masqué.
export async function addReview(
  app: INestApplication,
  bookingId: string,
  side: 'RENTER' | 'OWNER',
  input: {
    authorId: string;
    rating?: number;
    criteria?: number;
    comment?: string;
    state?: 'published' | 'pending' | 'hidden';
    publishedDaysAgo?: number;
  },
): Promise<string> {
  const state = input.state ?? 'published';
  const publishedAt =
    state === 'pending' ? null : new Date(Date.now() - (input.publishedDaysAgo ?? 0) * DAY_MS);
  const review = await app.get(PrismaService).review.create({
    data: {
      bookingId,
      side,
      authorId: input.authorId,
      rating: input.rating ?? 5,
      vehicleRating: input.criteria ?? input.rating ?? 5,
      punctualityRating: input.criteria ?? input.rating ?? 5,
      communicationRating: input.criteria ?? input.rating ?? 5,
      comment: input.comment ?? null,
      publishedAt,
      hiddenAt: state === 'hidden' ? new Date() : null,
    },
  });
  return review.id;
}
