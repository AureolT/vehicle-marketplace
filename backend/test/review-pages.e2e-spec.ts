import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RateLimiter } from '../src/redis/rate-limiter.service.js';
import { publishedVehicle, randomPhone, verifiedRenter } from './support/bookings.js';
import { resetState } from './support/reset.js';
import { agencyTeam } from './support/rentals.js';
import { addReview, completedBooking } from './support/reviews.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

describe('Avis publiés, profils publics et signalements (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Actor;
  let renter: Actor;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());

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
    owner = await createUser(app, {
      roles: ['RENTER', 'OWNER'],
      firstName: 'Koffi',
      lastName: 'Mensah',
      phone: randomPhone(),
    });
    renter = await verifiedRenter(app);
    vehicleId = await publishedVehicle(app, { ownerUserId: owner.user.id });
  });

  // Une location terminée du véhicule par un nouveau locataire, et son avis.
  async function rentalReviewed(rating: number, state?: 'published' | 'pending' | 'hidden') {
    const guest = await verifiedRenter(app);
    const bookingId = await completedBooking(app, {
      vehicleId,
      renterId: guest.user.id,
      ownerUserId: owner.user.id,
      endedDaysAgo: 20,
    });
    const reviewId = await addReview(app, bookingId, 'RENTER', {
      authorId: guest.user.id,
      rating,
      criteria: 4,
      comment: `Note ${rating}`,
      state,
    });
    return { guest, bookingId, reviewId };
  }

  it('montre la note du véhicule dans la recherche et sur la fiche à partir de 3 avis', async () => {
    await rentalReviewed(5);
    await rentalReviewed(4);
    await rentalReviewed(1, 'pending');
    await rentalReviewed(1, 'hidden');

    const search = async () =>
      (await http().get('/api/v1/listings?city=cotonou').expect(200)).body.data[0];
    const first = await search();
    expect(first.rating).toEqual({
      count: 2,
      average: null,
      vehicleAverage: null,
      punctualityAverage: null,
      communicationAverage: null,
    });
    expect(first.publisher).toMatchObject({ kind: 'OWNER', profileId: owner.user.id });

    await rentalReviewed(5);
    expect((await search()).rating).toEqual({
      count: 3,
      average: 4.7,
      vehicleAverage: 4,
      punctualityAverage: 4,
      communicationAverage: 4,
    });
    const detail = await http().get(`/api/v1/listings/${vehicleId}`).expect(200);
    expect(detail.body.rating.average).toBe(4.7);

    const page = await http().get(`/api/v1/listings/${vehicleId}/reviews`).expect(200);
    expect(page.body).toMatchObject({ page: 1, pageSize: 10, total: 3 });
    expect(page.body.data.map((review: { comment: string }) => review.comment).sort()).toEqual([
      'Note 4',
      'Note 5',
      'Note 5',
    ]);
    expect(page.body.data[0]).toMatchObject({
      side: 'RENTER',
      author: 'Rodrigue A.',
      reportedByMe: false,
    });
    expect(page.body.data[0].period).toMatch(/^\d{4}-\d{2}$/);
    const beyond = await http().get(`/api/v1/listings/${vehicleId}/reviews?page=2`).expect(200);
    expect(beyond.body.data).toEqual([]);

    await prisma.vehicle.update({ where: { id: vehicleId }, data: { status: 'ARCHIVED' } });
    await http().get(`/api/v1/listings/${vehicleId}/reviews`).expect(404);
  });

  it('montre le profil public d’un propriétaire, sans coordonnées ; 404 sinon', async () => {
    const { bookingId } = await rentalReviewed(5);
    await rentalReviewed(4);
    await rentalReviewed(3);
    // L'avis du loueur sur le locataire ne compte pas dans la note du loueur.
    await addReview(app, bookingId, 'OWNER', { authorId: owner.user.id, rating: 1 });

    const profile = await http().get(`/api/v1/profiles/owners/${owner.user.id}`).expect(200);
    expect(profile.body).toMatchObject({
      kind: 'OWNER',
      id: owner.user.id,
      displayName: 'Koffi M.',
      badges: ['Téléphone vérifié'],
      city: 'Cotonou',
      completedRentals: 3,
      rating: { count: 3, average: 4 },
    });
    expect(profile.body.listings).toHaveLength(1);
    const text = JSON.stringify(profile.body);
    expect(text).not.toContain('Mensah');
    expect(text).not.toContain(owner.user.phone!);
    expect(text).not.toContain(owner.user.email);

    // Annonce retirée : ses avis restent sur le profil.
    await prisma.vehicle.update({ where: { id: vehicleId }, data: { status: 'ARCHIVED' } });
    const reviews = await http()
      .get(`/api/v1/profiles/owners/${owner.user.id}/reviews`)
      .expect(200);
    expect(reviews.body.total).toBe(3);
    expect(
      (await http().get(`/api/v1/profiles/owners/${owner.user.id}`).expect(200)).body.listings,
    ).toEqual([]);

    await http().get(`/api/v1/profiles/owners/${renter.user.id}`).expect(404);
    await prisma.user.update({ where: { id: owner.user.id }, data: { status: 'SUSPENDED' } });
    await http().get(`/api/v1/profiles/owners/${owner.user.id}`).expect(404);
    await http().get(`/api/v1/profiles/owners/${owner.user.id}/reviews`).expect(404);
  });

  it('montre le profil public d’une agence vérifiée seulement', async () => {
    const { agency } = await agencyTeam(app, owner);
    const agencyVehicle = await publishedVehicle(app, { agencyId: agency.id, ownerUserId: null });
    const bookingId = await completedBooking(app, {
      vehicleId: agencyVehicle,
      renterId: renter.user.id,
      agencyId: agency.id,
      endedDaysAgo: 20,
    });
    await addReview(app, bookingId, 'RENTER', { authorId: renter.user.id, rating: 4 });

    const profile = await http().get(`/api/v1/profiles/agencies/${agency.id}`).expect(200);
    expect(profile.body).toMatchObject({
      kind: 'AGENCY',
      displayName: 'Cotonou Auto Location',
      badges: ['Agence vérifiée'],
      city: 'Cotonou',
      completedRentals: 1,
      rating: { count: 1, average: null },
    });
    expect(profile.body.listings[0].publisher).toMatchObject({
      kind: 'AGENCY',
      profileId: agency.id,
    });
    expect(JSON.stringify(profile.body)).not.toContain(agency.phone);
    const reviews = await http().get(`/api/v1/profiles/agencies/${agency.id}/reviews`).expect(200);
    expect(reviews.body.data[0]).toMatchObject({ author: 'Rodrigue A.', rating: 4 });

    await prisma.agency.update({
      where: { id: agency.id },
      data: { status: 'PENDING_VERIFICATION' },
    });
    await http().get(`/api/v1/profiles/agencies/${agency.id}`).expect(404);
  });

  it('montre les avis sur un locataire aux seuls loueurs de ses demandes', async () => {
    // Avis d'un loueur précédent (une agence) sur Rodrigue.
    const holder = await createUser(app, {
      roles: ['OWNER'],
      firstName: 'Afi',
      lastName: 'Dossou',
    });
    const { agency, manager, driver } = await agencyTeam(app, holder);
    const agencyVehicle = await publishedVehicle(app, { agencyId: agency.id, ownerUserId: null });
    const past = await completedBooking(app, {
      vehicleId: agencyVehicle,
      renterId: renter.user.id,
      agencyId: agency.id,
      endedDaysAgo: 30,
    });
    await addReview(app, past, 'OWNER', {
      authorId: manager.user.id,
      rating: 4,
      comment: 'Locataire soigneux.',
    });
    await addReview(app, past, 'RENTER', { authorId: renter.user.id, rating: 5 });
    // Nouvelle demande de Rodrigue chez Koffi.
    const request_ = await completedBooking(app, {
      vehicleId,
      renterId: renter.user.id,
      ownerUserId: owner.user.id,
      status: 'IN_PROGRESS',
    });
    const path = `/api/v1/bookings/${request_}/renter-reviews`;

    const seen = await http().get(path).set('Cookie', owner.cookie).expect(200);
    expect(seen.body).toMatchObject({ total: 1, rating: { count: 1, average: null } });
    expect(seen.body.data[0]).toMatchObject({
      side: 'OWNER',
      author: 'Cotonou Auto Location',
      comment: 'Locataire soigneux.',
    });
    await http().get(path).set('Cookie', renter.cookie).expect(404);
    const stranger = await createUser(app);
    await http().get(path).set('Cookie', stranger.cookie).expect(404);
    await http()
      .get(`/api/v1/bookings/${past}/renter-reviews`)
      .set('Cookie', driver.cookie)
      .expect(404);
    await http().get(path).expect(401);
  });

  it('liste les avis reçus et écrits du compte', async () => {
    const bookingId = await completedBooking(app, {
      vehicleId,
      renterId: renter.user.id,
      ownerUserId: owner.user.id,
      endedDaysAgo: 3,
    });
    await addReview(app, bookingId, 'RENTER', { authorId: renter.user.id, state: 'pending' });
    const older = await completedBooking(app, {
      vehicleId,
      renterId: renter.user.id,
      ownerUserId: owner.user.id,
      endedDaysAgo: 40,
    });
    await addReview(app, older, 'OWNER', { authorId: owner.user.id, rating: 4 });
    await addReview(app, older, 'RENTER', { authorId: renter.user.id, rating: 5 });

    const received = await http().get('/api/v1/reviews/mine').set('Cookie', renter.cookie);
    expect(received.status).toBe(200);
    expect(received.body.data).toHaveLength(1);
    expect(received.body.data[0]).toMatchObject({
      bookingId: older,
      side: 'OWNER',
      author: 'Koffi M.',
      subject: 'Rodrigue A.',
      vehicle: 'Toyota RAV4',
    });
    const written = await http()
      .get('/api/v1/reviews/mine?direction=written')
      .set('Cookie', renter.cookie)
      .expect(200);
    expect(written.body.total).toBe(2);
    const pending = written.body.data.find(
      (review: { bookingId: string }) => review.bookingId === bookingId,
    );
    expect(pending).toMatchObject({ publishedAt: null, subject: 'Koffi M.' });

    const ownerReceived = await http().get('/api/v1/reviews/mine').set('Cookie', owner.cookie);
    expect(ownerReceived.body.data.map((review: { side: string }) => review.side)).toEqual([
      'RENTER',
    ]);
  });

  it('enregistre un signalement par compte, sans masquer l’avis', async () => {
    const { guest, reviewId } = await rentalReviewed(1);
    const reader = await createUser(app);
    const path = `/api/v1/reviews/${reviewId}/reports`;

    await http().post(path).send({ reason: 'FAKE' }).expect(401);
    const invalid = await http().post(path).set('Cookie', reader.cookie).send({ reason: 'BAD' });
    expect(invalid.status).toBe(400);
    const created = await http()
      .post(path)
      .set('Cookie', reader.cookie)
      .send({ reason: 'FAKE', comment: '  Jamais loué ce véhicule.  ' })
      .expect(201);
    expect(created.body).toMatchObject({ reviewId, reason: 'FAKE' });
    const stored = await prisma.reviewReport.findFirstOrThrow({ where: { reviewId } });
    expect(stored).toMatchObject({
      reporterId: reader.user.id,
      comment: 'Jamais loué ce véhicule.',
    });
    const again = await http().post(path).set('Cookie', reader.cookie).send({ reason: 'ABUSIVE' });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('REVIEW_ALREADY_REPORTED');
    const own = await http().post(path).set('Cookie', guest.cookie).send({ reason: 'FAKE' });
    expect(own.status).toBe(409);
    expect(own.body.code).toBe('REVIEW_OWN');
    await http().post(path).set('Cookie', owner.cookie).send({ reason: 'ABUSIVE' }).expect(201);

    // L'avis reste visible ; le compte voit qu'il l'a signalé.
    const reviewsPath = `/api/v1/listings/${vehicleId}/reviews`;
    const signedIn = await http().get(reviewsPath).set('Cookie', reader.cookie).expect(200);
    expect(signedIn.body.data[0]).toMatchObject({ id: reviewId, reportedByMe: true });
    const anonymous = await http().get(reviewsPath).expect(200);
    expect(anonymous.body.data[0].reportedByMe).toBe(false);
    expect(
      await prisma.auditEvent.count({ where: { action: 'review.reported', targetId: reviewId } }),
    ).toBe(2);

    const { reviewId: pending } = await rentalReviewed(2, 'pending');
    await http()
      .post(`/api/v1/reviews/${pending}/reports`)
      .set('Cookie', reader.cookie)
      .send({ reason: 'FAKE' })
      .expect(404);
  });

  it('réserve le signalement d’un avis sur un locataire à ce locataire et à ses loueurs', async () => {
    const bookingId = await completedBooking(app, {
      vehicleId,
      renterId: renter.user.id,
      ownerUserId: owner.user.id,
      endedDaysAgo: 20,
    });
    const reviewId = await addReview(app, bookingId, 'OWNER', {
      authorId: owner.user.id,
      rating: 2,
    });
    const path = `/api/v1/reviews/${reviewId}/reports`;
    const stranger = await createUser(app);
    await http().post(path).set('Cookie', stranger.cookie).send({ reason: 'FAKE' }).expect(404);
    const own = await http().post(path).set('Cookie', owner.cookie).send({ reason: 'FAKE' });
    expect(own.body.code).toBe('REVIEW_OWN');
    await http()
      .post(path)
      .set('Cookie', renter.cookie)
      .send({ reason: 'PERSONAL_DATA' })
      .expect(201);
    const state = await http()
      .get(`/api/v1/bookings/${bookingId}/reviews`)
      .set('Cookie', renter.cookie)
      .expect(200);
    expect(state.body.theirs).toMatchObject({ id: reviewId, reportedByMe: true });

    // Un autre loueur qui a reçu une demande de Rodrigue voit l'avis, et peut le signaler.
    const other = await createUser(app, {
      roles: ['OWNER'],
      firstName: 'Ayaba',
      lastName: 'Hounsa',
    });
    const otherVehicle = await publishedVehicle(app, { ownerUserId: other.user.id });
    await completedBooking(app, {
      vehicleId: otherVehicle,
      renterId: renter.user.id,
      ownerUserId: other.user.id,
      status: 'IN_PROGRESS',
    });
    await http().post(path).set('Cookie', other.cookie).send({ reason: 'ABUSIVE' }).expect(201);
  });

  it('limite les signalements à 20 par heure', async () => {
    const { reviewId } = await rentalReviewed(1);
    const reader = await createUser(app);
    const limiter = app.get(RateLimiter);
    for (let i = 0; i < 20; i++) await limiter.consume(`review-report:${reader.user.id}`, 20, 3600);
    const refused = await http()
      .post(`/api/v1/reviews/${reviewId}/reports`)
      .set('Cookie', reader.cookie)
      .send({ reason: 'FAKE' });
    expect(refused.status).toBe(429);
    expect(await prisma.reviewReport.count()).toBe(0);
  });
});
