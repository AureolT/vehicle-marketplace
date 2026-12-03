import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { day, inDays, publishedVehicle } from './support/bookings.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

// Garanties de la base pour les avis et les e-mails (AVIS.md) : un avis par côté et par réservation, sur
// une location terminée, notes de 1 à 5, modération sur un avis publié, un signalement par compte.
describe('Modèle des avis et des e-mails (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ownerId: string;
  let renterId: string;
  let bookingId: string;

  const review = (
    overrides: Partial<Prisma.ReviewUncheckedCreateInput> = {},
  ): Prisma.ReviewUncheckedCreateInput => ({
    bookingId,
    side: 'RENTER',
    authorId: renterId,
    rating: 5,
    vehicleRating: 5,
    punctualityRating: 4,
    communicationRating: 5,
    comment: 'Véhicule propre, remise à l’heure.',
    ...overrides,
  });

  const complete = async () => {
    const startedAt = new Date(Date.now() - 7 * 24 * 3600 * 1000);
    await prisma.booking.update({
      where: { id: bookingId },
      data: { status: 'IN_PROGRESS', startedAt },
    });
    await prisma.booking.update({
      where: { id: bookingId },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetState(app);
    ownerId = (await createUser(app, { roles: ['RENTER', 'OWNER'] })).user.id;
    renterId = (await createUser(app)).user.id;
    const vehicleId = await publishedVehicle(app, { ownerUserId: ownerId });
    bookingId = (
      await prisma.booking.create({
        data: {
          reference: 'DH-00000001',
          vehicleId,
          renterId,
          ownerUserId: ownerId,
          status: 'CONFIRMED',
          startsOn: day(inDays(-7)),
          endsOn: day(inDays(-1)),
          days: 7,
          withDriver: false,
          dailyPrice: 25_000,
          baseAmount: 175_000,
          discountPercent: 10,
          discountAmount: 17_500,
          totalAmount: 157_500,
          depositAmount: 100_000,
          commissionRateBps: 1000,
          respondBy: new Date(Date.now() - 20 * 24 * 3600 * 1000),
          respondedAt: new Date(Date.now() - 20 * 24 * 3600 * 1000),
          payBy: new Date(Date.now() - 19 * 24 * 3600 * 1000),
          paidAt: new Date(Date.now() - 19 * 24 * 3600 * 1000),
          createdAt: new Date(Date.now() - 21 * 24 * 3600 * 1000),
        },
      })
    ).id;
  });

  it('refuse un avis sur une location qui n’est pas terminée', async () => {
    await expect(prisma.review.create({ data: review() })).rejects.toThrow(
      /Avis sur une location qui n.est pas terminée/,
    );
    await prisma.booking.update({
      where: { id: bookingId },
      data: { status: 'IN_PROGRESS', startedAt: new Date() },
    });
    await expect(prisma.review.create({ data: review() })).rejects.toThrow(
      /Avis sur une location qui n.est pas terminée/,
    );
  });

  it('garde un seul avis par côté et par réservation', async () => {
    await complete();
    await prisma.review.create({ data: review() });
    await prisma.review.create({ data: review({ side: 'OWNER', authorId: ownerId }) });
    await expect(prisma.review.create({ data: review() })).rejects.toThrow(/booking_id|side/);
  });

  it('borne les notes de 1 à 5 et refuse un commentaire vide', async () => {
    await complete();
    for (const overrides of [
      { rating: 0 },
      { rating: 6 },
      { vehicleRating: 0 },
      { punctualityRating: 6 },
      { communicationRating: -1 },
    ]) {
      await expect(prisma.review.create({ data: review(overrides) })).rejects.toThrow(
        /reviews_ratings_check/,
      );
    }
    await expect(prisma.review.create({ data: review({ comment: '   ' }) })).rejects.toThrow(
      /reviews_comment_check/,
    );
    await prisma.review.create({ data: review({ comment: null }) });
  });

  it('ne modère qu’un avis publié', async () => {
    await complete();
    await expect(prisma.review.create({ data: review({ hiddenAt: new Date() }) })).rejects.toThrow(
      /reviews_moderation_check/,
    );
    await expect(
      prisma.review.create({ data: review({ moderatedComment: 'Véhicule propre.' }) }),
    ).rejects.toThrow(/reviews_moderation_check/);
    await prisma.review.create({
      data: review({ publishedAt: new Date(), moderatedComment: 'Véhicule propre.' }),
    });
  });

  it('garde un signalement par compte et par avis, effacé avec l’avis', async () => {
    await complete();
    const { id: reviewId } = await prisma.review.create({
      data: review({ publishedAt: new Date() }),
    });
    await prisma.reviewReport.create({
      data: { reviewId, reporterId: ownerId, reason: 'PERSONAL_DATA' },
    });
    await expect(
      prisma.reviewReport.create({ data: { reviewId, reporterId: ownerId, reason: 'ABUSIVE' } }),
    ).rejects.toThrow(/review_id|reporter_id/);
    await expect(
      prisma.reviewReport.create({
        data: { reviewId, reporterId: renterId, reason: 'FAKE', comment: ' ' },
      }),
    ).rejects.toThrow(/review_reports_comment_check/);
    await prisma.review.delete({ where: { id: reviewId } });
    expect(await prisma.reviewReport.count()).toBe(0);
  });

  it('garde un rappel par réservation et par échéance, et un choix d’e-mail par famille', async () => {
    await prisma.bookingReminder.create({ data: { bookingId, kind: 'PAYMENT' } });
    await expect(
      prisma.bookingReminder.create({ data: { bookingId, kind: 'PAYMENT' } }),
    ).rejects.toThrow(/booking_id|kind/);
    await prisma.bookingReminder.create({ data: { bookingId, kind: 'DEPARTURE' } });

    await prisma.emailOptOut.create({ data: { userId: renterId, family: 'REMINDERS' } });
    await expect(
      prisma.emailOptOut.create({ data: { userId: renterId, family: 'REMINDERS' } }),
    ).rejects.toThrow(/user_id|family/);
    await prisma.emailOptOut.create({ data: { userId: renterId, family: 'REVIEWS' } });
  });
});
