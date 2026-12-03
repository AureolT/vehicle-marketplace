import type { MockInstance } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { InspectionsService } from '../src/inspections/inspections.service.js';
import { PaymentJobs } from '../src/payments/payment-jobs.js';
import { PaymentProvider } from '../src/payments/payment-provider.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ReviewsService } from '../src/reviews/reviews.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { publishedVehicle, randomPhone, verifiedRenter } from './support/bookings.js';
import { FakePaymentProvider } from './support/fake-payment.provider.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { fillInspection, inspectionPath, startRental } from './support/inspections.js';
import { resetState } from './support/reset.js';
import { agencyTeam, paidBooking } from './support/rentals.js';
import { completedBooking } from './support/reviews.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

const DAY = 24 * 3600 * 1000;
const fiveStars = {
  rating: 5,
  vehicleRating: 5,
  punctualityRating: 4,
  communicationRating: 5,
  comment: 'Véhicule propre, remise à l’heure.',
};

describe('Avis croisés (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let reviews: ReviewsService;
  let owner: Actor;
  let renter: Actor;
  let vehicleId: string;
  let addJob: MockInstance<PaymentJobs['add']>;
  const http = () => request(app.getHttpServer());
  const provider = new FakePaymentProvider();
  const sms = new FakeSmsSender();
  const path = (id: string) => `/api/v1/bookings/${id}/reviews`;
  const notifications = (userId: string, type: string) =>
    prisma.notification.findMany({ where: { userId, type: type as never } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PaymentProvider)
      .useValue(provider)
      .overrideProvider(SmsSender)
      .useValue(sms)
      .compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
    reviews = app.get(ReviewsService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetState(app);
    owner = await createUser(app, {
      roles: ['RENTER', 'OWNER'],
      firstName: 'Koffi',
      lastName: 'Mensah',
      phone: randomPhone(),
    });
    renter = await verifiedRenter(app);
    vehicleId = await publishedVehicle(app, { ownerUserId: owner.user.id });
    provider.clear();
    sms.clear();
    vi.restoreAllMocks();
    addJob = vi.spyOn(app.get(PaymentJobs), 'add').mockResolvedValue();
    // Réservations dans 10 jours : l'état des lieux de départ est ouvert pour ces tests.
    Object.assign(app.get(InspectionsService).settings, { opensDaysBefore: 30 });
  });

  it('invite les deux parties à la fin de la location, puis publie les deux avis ensemble', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    const early = await http().post(path(id)).set('Cookie', renter.cookie).send(fiveStars);
    expect(early.status).toBe(409);
    expect(early.body.code).toBe('REVIEW_NOT_OPEN');
    await startRental(app, id, owner, renter);
    await fillInspection(app, id, 'return', owner.cookie, { odometerKm: 85_498 });
    await http()
      .post(`${inspectionPath(id, 'return')}/submit`)
      .set('Cookie', owner.cookie)
      .expect(200);
    await http()
      .post(`${inspectionPath(id, 'return')}/sign`)
      .set('Cookie', renter.cookie)
      .send({ version: 1 })
      .expect(200);

    const [invited] = await notifications(renter.user.id, 'REVIEW_INVITATION');
    expect(invited).toMatchObject({
      title: 'Comment s’est passée votre location ?',
      link: `/compte/reservations/${id}/avis`,
    });
    expect(invited!.body).toMatch(/^Notez Koffi M\. et la Toyota RAV4 avant le /);
    expect(await notifications(owner.user.id, 'REVIEW_INVITATION')).toHaveLength(1);
    const scheduled = addJob.mock.calls.filter(([name]) => name === 'review-deadline');
    expect(scheduled.map(([, , options]) => options?.jobId)).toHaveLength(2);

    const opened = await http().get(path(id)).set('Cookie', renter.cookie).expect(200);
    expect(opened.body).toMatchObject({
      side: 'RENTER',
      subject: 'Koffi M.',
      bookingStatus: 'COMPLETED',
      writable: true,
      mine: null,
      theirs: null,
    });

    const sent = await http()
      .post(path(id))
      .set('Cookie', renter.cookie)
      .send(fiveStars)
      .expect(201);
    expect(sent.body).toMatchObject({
      writable: false,
      mine: { side: 'RENTER', rating: 5, publishedAt: null, period: expect.any(String) },
      theirs: null,
    });
    const ownerView = await http().get(path(id)).set('Cookie', owner.cookie).expect(200);
    expect(ownerView.body).toMatchObject({ side: 'OWNER', writable: true, theirs: null });

    const again = await http().post(path(id)).set('Cookie', renter.cookie).send(fiveStars);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('REVIEW_ALREADY_SENT');

    await http()
      .post(path(id))
      .set('Cookie', owner.cookie)
      .send({ ...fiveStars, comment: 'Locataire soigneux et ponctuel.' })
      .expect(201);
    const both = await http().get(path(id)).set('Cookie', renter.cookie).expect(200);
    expect(both.body.mine.publishedAt).toEqual(expect.any(String));
    expect(both.body.theirs).toMatchObject({
      side: 'OWNER',
      author: 'Koffi M.',
      comment: 'Locataire soigneux et ponctuel.',
    });
    expect(await notifications(renter.user.id, 'REVIEW_PUBLISHED')).toHaveLength(1);
    expect(await notifications(owner.user.id, 'REVIEW_PUBLISHED')).toHaveLength(1);
    expect(await prisma.auditEvent.count({ where: { action: { startsWith: 'review.' } } })).toBe(3);
  });

  it('réserve l’avis aux parties d’une location terminée', async () => {
    const stranger = await createUser(app);
    const running = await completedBooking(app, {
      vehicleId,
      renterId: renter.user.id,
      ownerUserId: owner.user.id,
      status: 'IN_PROGRESS',
    });
    const state = await http().get(path(running)).set('Cookie', renter.cookie).expect(200);
    expect(state.body).toMatchObject({ writable: false, writeBy: null });
    const refused = await http().post(path(running)).set('Cookie', owner.cookie).send(fiveStars);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('REVIEW_NOT_OPEN');

    const done = await completedBooking(app, {
      vehicleId,
      renterId: renter.user.id,
      ownerUserId: owner.user.id,
    });
    await http().get(path(done)).set('Cookie', stranger.cookie).expect(404);
    await http().post(path(done)).set('Cookie', stranger.cookie).send(fiveStars).expect(404);
  });

  it('refuse une note hors de 1 à 5 et un commentaire avec des coordonnées', async () => {
    const id = await completedBooking(app, {
      vehicleId,
      renterId: renter.user.id,
      ownerUserId: owner.user.id,
    });
    await http()
      .post(path(id))
      .set('Cookie', renter.cookie)
      .send({ ...fiveStars, rating: 0 })
      .expect(400);
    await http()
      .post(path(id))
      .set('Cookie', renter.cookie)
      .send({ rating: 5, vehicleRating: 5, communicationRating: 5 })
      .expect(400);
    for (const comment of ['Appelez-moi au 01 97 55 00 00', 'koffi@example.com', 'www.loc.bj']) {
      const res = await http()
        .post(path(id))
        .set('Cookie', renter.cookie)
        .send({ ...fiveStars, comment })
        .expect(400);
      expect(JSON.stringify(res.body.message)).toMatch(/Retirez les coordonnées et les liens/);
    }
    const blank = await http()
      .post(path(id))
      .set('Cookie', renter.cookie)
      .send({ ...fiveStars, comment: '   ' })
      .expect(201);
    expect(blank.body.mine.comment).toBeNull();
  });

  it('relance au 7e jour qui n’a pas écrit, puis publie l’avis seul à la fin du délai', async () => {
    const id = await completedBooking(app, {
      vehicleId,
      renterId: renter.user.id,
      ownerUserId: owner.user.id,
      endedDaysAgo: 8,
    });
    await http().post(path(id)).set('Cookie', renter.cookie).send(fiveStars).expect(201);

    expect(await reviews.sweep()).toBe(1);
    expect(await reviews.sweep()).toBe(0);
    const [reminder] = await notifications(owner.user.id, 'REVIEW_REMINDER');
    expect(reminder).toMatchObject({ title: 'Votre avis est attendu' });
    expect(reminder!.body).toMatch(/pour noter .+ \(location de la Toyota RAV4\)/);
    expect(await notifications(renter.user.id, 'REVIEW_REMINDER')).toHaveLength(0);

    const later = new Date(Date.now() + 7 * DAY);
    expect(await reviews.sweep(later)).toBe(1);
    expect(await reviews.sweep(later)).toBe(0);
    const renterView = await http().get(path(id)).set('Cookie', renter.cookie).expect(200);
    expect(renterView.body.mine.publishedAt).toEqual(expect.any(String));
    expect(await notifications(renter.user.id, 'REVIEW_PUBLISHED')).toMatchObject([
      { title: 'Votre avis est publié' },
    ]);
    expect(await notifications(owner.user.id, 'REVIEW_PUBLISHED')).toMatchObject([
      { title: 'Nouvel avis' },
    ]);
    const ownerView = await http().get(path(id)).set('Cookie', owner.cookie).expect(200);
    expect(ownerView.body.theirs).toMatchObject({ side: 'RENTER', rating: 5 });

    await prisma.booking.update({
      where: { id },
      data: { completedAt: new Date(Date.now() - 15 * DAY) },
    });
    const closed = await http().post(path(id)).set('Cookie', owner.cookie).send(fiveStars);
    expect(closed.status).toBe(409);
    expect(closed.body.code).toBe('REVIEW_CLOSED');
    const state = await http().get(path(id)).set('Cookie', owner.cookie).expect(200);
    expect(state.body.writable).toBe(false);
  });

  it('ne publie qu’une fois quand les deux avis arrivent ensemble', async () => {
    const id = await completedBooking(app, {
      vehicleId,
      renterId: renter.user.id,
      ownerUserId: owner.user.id,
    });
    const [a, b] = await Promise.all([
      http().post(path(id)).set('Cookie', renter.cookie).send(fiveStars),
      http().post(path(id)).set('Cookie', owner.cookie).send(fiveStars),
    ]);
    expect([a.status, b.status]).toEqual([201, 201]);
    const rows = await prisma.review.findMany({ where: { bookingId: id } });
    expect(rows.every((row) => row.publishedAt !== null)).toBe(true);
    expect(await prisma.notification.count({ where: { type: 'REVIEW_PUBLISHED' } })).toBe(2);
  });

  it('laisse le titulaire ou un gérant écrire l’avis de l’agence, une fois, jamais le chauffeur', async () => {
    const { agency, manager, driver } = await agencyTeam(app, owner);
    const agencyVehicle = await publishedVehicle(app, { agencyId: agency.id, ownerUserId: null });
    const id = await completedBooking(app, {
      vehicleId: agencyVehicle,
      renterId: renter.user.id,
      agencyId: agency.id,
    });
    await prisma.booking.update({
      where: { id },
      data: {
        withDriver: true,
        driverDailyPrice: 10_000,
        driverAmount: 70_000,
        totalAmount: 227_500,
        driverId: driver.user.id,
      },
    });
    await http().get(path(id)).set('Cookie', driver.cookie).expect(404);
    await http().post(path(id)).set('Cookie', driver.cookie).send(fiveStars).expect(404);

    const [a, b] = await Promise.all([
      http().post(path(id)).set('Cookie', owner.cookie).send(fiveStars),
      http().post(path(id)).set('Cookie', manager.cookie).send(fiveStars),
    ]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([201, 409]);
    const view = await http().get(path(id)).set('Cookie', renter.cookie).expect(200);
    expect(view.body).toMatchObject({ subject: 'Cotonou Auto Location', theirs: null });
    await http().post(path(id)).set('Cookie', renter.cookie).send(fiveStars).expect(201);
    const published = await http().get(path(id)).set('Cookie', renter.cookie).expect(200);
    expect(published.body.theirs).toMatchObject({ author: 'Cotonou Auto Location' });
  });
});
