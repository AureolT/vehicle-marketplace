import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PaymentJobs } from '../src/payments/payment-jobs.js';
import { PaymentProvider } from '../src/payments/payment-provider.js';
import { PaymentsService } from '../src/payments/payments.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { inDays, publishedVehicle, randomPhone, verifiedRenter } from './support/bookings.js';
import { FakePaymentProvider } from './support/fake-payment.provider.js';
import { resetState } from './support/reset.js';
import { paidBooking } from './support/rentals.js';
import { addReview, completedBooking } from './support/reviews.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

const HOUR = 3600 * 1000;

// Administration (CU-ADM-01 à CU-ADM-04) : tableau de bord, argent à traiter, avis signalés, comptes,
// annonces, villes, réglages et journal d'audit.
describe('Administration (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Actor;
  let renter: Actor;
  let admin: Actor;
  let vehicleId: string;
  let jobs: ReturnType<typeof vi.spyOn>;
  const http = () => request(app.getHttpServer());
  const provider = new FakePaymentProvider();
  const as = (actor: Actor) => ({
    get: (path: string) => http().get(`/api/v1${path}`).set('Cookie', actor.cookie),
    post: (path: string, body: object = {}) =>
      http().post(`/api/v1${path}`).set('Cookie', actor.cookie).send(body),
    patch: (path: string, body: object) =>
      http().patch(`/api/v1${path}`).set('Cookie', actor.cookie).send(body),
    put: (path: string, body: object) =>
      http().put(`/api/v1${path}`).set('Cookie', actor.cookie).send(body),
  });

  // Demande acceptée, en attente de paiement.
  const accepted = async () => {
    const created = await as(renter)
      .post('/bookings', {
        vehicleId,
        startsOn: inDays(10),
        endsOn: inDays(16),
        withDriver: false,
        expectedTotalAmount: 157_500,
      })
      .expect(201);
    await as(owner).post(`/bookings/received/${created.body.id}/accept`).expect(200);
    return created.body.id as string;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PaymentProvider)
      .useValue(provider)
      .compile();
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
    admin = await createUser(app, { roles: ['ADMIN'], firstName: 'Mariam', lastName: 'Adjovi' });
    vehicleId = await publishedVehicle(app, { ownerUserId: owner.user.id });
    provider.clear();
    vi.restoreAllMocks();
    jobs = vi.spyOn(app.get(PaymentJobs), 'add').mockResolvedValue();
  });

  it('réserve l’espace d’administration au rôle ADMIN', async () => {
    for (const path of [
      '/admin/dashboard',
      '/admin/money',
      '/admin/reviews',
      '/admin/vehicles',
      '/admin/cities',
      '/admin/settings',
      '/admin/audit',
      `/admin/users/${owner.user.id}`,
    ]) {
      await as(owner).get(path).expect(403);
      await http().get(`/api/v1${path}`).expect(401);
    }
    const settings = await as(admin).get('/admin/settings').expect(200);
    expect(settings.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'BOOKING_COMMISSION_RATE_BPS', group: 'Argent' }),
        expect.objectContaining({ key: 'DISPUTE_RESPONSE_HOURS', value: '48' }),
        expect.objectContaining({ key: 'responseHours', value: '24' }),
      ]),
    );
    expect(JSON.stringify(settings.body)).not.toMatch(/SECRET|API_KEY|DATABASE/);
  });

  it('met de côté un paiement au montant inattendu, puis le rembourse une seule fois', async () => {
    const id = await accepted();
    const started = await as(renter)
      .post(`/bookings/mine/${id}/payments`, {
        method: 'MOBILE_MONEY',
        network: 'MTN',
        phone: renter.user.phone,
      })
      .expect(201);
    provider.settle(provider.last().reference, 'SUCCEEDED', null, {
      amount: 250_000,
      currency: 'XOF',
    });
    await app.get(PaymentsService).check(started.body.id as string);
    expect(
      await prisma.payment.findUniqueOrThrow({ where: { id: started.body.id } }),
    ).toMatchObject({
      status: 'SET_ASIDE',
      receivedAmount: 250_000,
      receivedCurrency: 'XOF',
      applied: false,
    });
    expect(await prisma.booking.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'ACCEPTED',
    });
    const seen = await as(renter)
      .get(`/bookings/mine/${id}/payments/${started.body.id}`)
      .expect(200);
    expect(seen.body).toMatchObject({
      status: 'SET_ASIDE',
      failure: expect.stringMatching(/mis de côté/),
    });

    const dashboard = await as(admin).get('/admin/dashboard').expect(200);
    expect(dashboard.body.queues.setAsidePayments).toMatchObject({ count: 1 });
    const money = await as(admin).get('/admin/money').expect(200);
    expect(money.body.setAsidePayments).toMatchObject([
      { id: started.body.id, expectedAmount: 257_500, receivedAmount: 250_000, refunded: false },
    ]);

    const refunded = await as(admin).post(`/admin/payments/${started.body.id}/refund`).expect(200);
    expect(refunded.body).toMatchObject({ amount: 250_000 });
    expect(
      await prisma.transfer.findFirstOrThrow({ where: { reason: 'SET_ASIDE_REFUND' } }),
    ).toMatchObject({ kind: 'REFUND', amount: 250_000, renterId: renter.user.id, network: 'MTN' });
    await as(admin).post(`/admin/payments/${started.body.id}/refund`).expect(409);
    const [notice] = await prisma.notification.findMany({
      where: { userId: renter.user.id, type: 'PAYMENT_REFUNDED' },
    });
    expect(notice.body).toMatch(/250\s000 FCFA/);
    expect(
      await prisma.auditEvent.count({ where: { action: 'admin.payment.set_aside_refunded' } }),
    ).toBe(1);

    // La réservation attend toujours son paiement : le locataire peut payer de nouveau.
    await as(renter)
      .post(`/bookings/mine/${id}/payments`, {
        method: 'MOBILE_MONEY',
        network: 'MTN',
        phone: renter.user.phone,
      })
      .expect(201);
  });

  it('relance un virement à corriger vers le compte corrigé, et ceux en attente de solde', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    const payout = await prisma.transfer.create({
      data: {
        dedupeKey: `payout:departure:${id}:1`,
        kind: 'PAYOUT',
        reason: 'DEPARTURE',
        status: 'ACTION_REQUIRED',
        bookingId: id,
        ownerUserId: owner.user.id,
        network: 'MOOV',
        phone: '+2290195000000',
        amount: 141_750,
        grossAmount: 157_500,
        commissionAmount: 15_750,
        feeAmount: 0,
        feeRateBps: 0,
        feesPaidBy: 'PLATFORM',
        attempts: 2,
        failureReason: 'INVALID_PHONE',
        provider: 'feexpay',
        idempotencyKey: crypto.randomUUID(),
      },
    });

    const money = await as(admin).get('/admin/money').expect(200);
    expect(money.body.actionRequired).toMatchObject([
      {
        id: payout.id,
        recipient: 'Koffi M.',
        phone: expect.stringContaining('••'),
        retryable: false,
        blockedBy: expect.stringMatching(/corriger son compte/),
      },
    ]);
    await as(admin).post(`/admin/transfers/${payout.id}/retry`).expect(409);

    await prisma.payoutAccount.create({
      data: {
        ownerUserId: owner.user.id,
        network: 'MTN',
        phone: '+2290197111111',
        holderName: 'Koffi Mensah',
        usableFrom: new Date(Date.now() - HOUR),
      },
    });
    const retried = await as(admin).post(`/admin/transfers/${payout.id}/retry`).expect(200);
    expect(retried.body).toMatchObject({ status: 'READY', attempts: 0, failureReason: null });
    expect(jobs).toHaveBeenCalledWith('transfer-send', {
      transferId: payout.id,
    });
    await as(admin).post(`/admin/transfers/${payout.id}/retry`).expect(409);

    await prisma.transfer.update({
      where: { id: payout.id },
      data: {
        waitingFor: 'PLATFORM_BALANCE',
        failureReason: 'INSUFFICIENT_BALANCE',
        nextAttemptAt: new Date(Date.now() + HOUR),
      },
    });
    const waiting = await as(admin).get('/admin/money').expect(200);
    expect(waiting.body.waiting).toMatchObject([
      { network: 'MOOV', count: 1, totalAmount: 141_750 },
    ]);
    await as(admin).post('/admin/transfers/retry-waiting', { network: 'MTN' }).expect(409);
    const group = await as(admin)
      .post('/admin/transfers/retry-waiting', { network: 'MOOV' })
      .expect(200);
    expect(group.body).toEqual({ network: 'MOOV', retried: 1 });
    expect(await prisma.transfer.findUniqueOrThrow({ where: { id: payout.id } })).toMatchObject({
      status: 'READY',
      waitingFor: null,
      nextAttemptAt: null,
    });
    expect(await prisma.auditEvent.count({ where: { action: 'admin.transfer.retried' } })).toBe(2);
  });

  it('modère les avis signalés : passage masqué, avis masqué puis rétabli, avis conservé', async () => {
    const bookingId = await completedBooking(app, {
      vehicleId,
      renterId: renter.user.id,
      ownerUserId: owner.user.id,
    });
    const reviewId = await addReview(app, bookingId, 'RENTER', {
      authorId: renter.user.id,
      rating: 2,
      comment: 'Loueur injoignable, appelez-le au 0197000000 pour voir.',
    });
    const reporter = await createUser(app);
    await prisma.reviewReport.createMany({
      data: [
        { reviewId, reporterId: owner.user.id, reason: 'PERSONAL_DATA' },
        { reviewId, reporterId: reporter.user.id, reason: 'ABUSIVE', comment: 'Insultant' },
      ],
    });

    const queue = await as(admin).get('/admin/reviews').expect(200);
    expect(queue.body).toMatchObject({
      total: 1,
      data: [{ id: reviewId, openReports: 2, subject: 'Koffi M.', booking: { id: bookingId } }],
    });
    await as(admin)
      .post(`/admin/reviews/${reviewId}/moderation`, { action: 'MASK_PASSAGE' })
      .expect(400);
    await as(admin)
      .post(`/admin/reviews/${reviewId}/moderation`, { action: 'MASK_PASSAGE', passage: '0196' })
      .expect(400);
    const masked = await as(admin)
      .post(`/admin/reviews/${reviewId}/moderation`, {
        action: 'MASK_PASSAGE',
        passage: 'au 0197000000',
      })
      .expect(200);
    expect(masked.body).toMatchObject({
      moderatedComment:
        'Loueur injoignable, appelez-le [passage retiré par la modération] pour voir.',
      openReports: 0,
      hiddenAt: null,
    });
    const listing = await http().get(`/api/v1/listings/${vehicleId}/reviews`).expect(200);
    expect(JSON.stringify(listing.body)).toContain('[passage retiré par la modération]');
    expect(JSON.stringify(listing.body)).not.toContain('0197000000');
    expect(await prisma.notification.count({ where: { type: 'REVIEW_REPORT_CLOSED' } })).toBe(2);
    expect(await prisma.notification.count({ where: { type: 'REVIEW_MODERATED' } })).toBe(2);
    await as(admin).post(`/admin/reviews/${reviewId}/moderation`, { action: 'HIDE' }).expect(409);

    // Nouveau signalement après la décision : l'avis revient dans la file.
    const third = await createUser(app);
    await prisma.reviewReport.create({
      data: { reviewId, reporterId: third.user.id, reason: 'FAKE' },
    });
    await as(admin).post(`/admin/reviews/${reviewId}/moderation`, { action: 'HIDE' }).expect(200);
    const hidden = await http().get(`/api/v1/listings/${vehicleId}/reviews`).expect(200);
    expect(JSON.stringify(hidden.body)).not.toContain(reviewId);
    const written = await as(renter).get('/reviews/mine?direction=written').expect(200);
    expect(written.body.data).toMatchObject([{ id: reviewId, hidden: true }]);
    expect((await as(admin).get('/admin/reviews?state=hidden').expect(200)).body.total).toBe(1);

    await as(admin).post(`/admin/reviews/${reviewId}/restore`, {}).expect(400);
    await as(admin)
      .post(`/admin/reviews/${reviewId}/restore`, { reason: 'Avis authentique vérifié' })
      .expect(200);
    await as(admin)
      .post(`/admin/reviews/${reviewId}/restore`, { reason: 'Avis authentique vérifié' })
      .expect(409);
    const back = await http().get(`/api/v1/listings/${vehicleId}/reviews`).expect(200);
    expect(JSON.stringify(back.body)).toContain(reviewId);

    // Conserver : l'avis ne change pas, seul le signalement est clos.
    const other = await createUser(app);
    await prisma.reviewReport.create({
      data: { reviewId, reporterId: other.user.id, reason: 'OFF_TOPIC' },
    });
    const kept = await as(admin)
      .post(`/admin/reviews/${reviewId}/moderation`, { action: 'KEEP' })
      .expect(200);
    expect(kept.body).toMatchObject({ hiddenAt: null, openReports: 0 });
    expect(
      await prisma.auditEvent.count({
        where: { action: 'admin.review.moderated', targetId: reviewId },
      }),
    ).toBe(3);
  });

  it('suspend un compte : demandes closes, annonces masquées ; la réactivation les rend', async () => {
    const received = await as(renter)
      .post('/bookings', {
        vehicleId,
        startsOn: inDays(10),
        endsOn: inDays(16),
        withDriver: false,
        expectedTotalAmount: 157_500,
      })
      .expect(201);
    const otherOwner = await createUser(app, { roles: ['RENTER', 'OWNER'], phone: randomPhone() });
    const otherVehicle = await publishedVehicle(app, { ownerUserId: otherOwner.user.id });
    const ownerAsRenter = await prisma.booking.create({
      data: {
        reference: 'DH-00000099',
        vehicleId: otherVehicle,
        renterId: owner.user.id,
        ownerUserId: otherOwner.user.id,
        status: 'PENDING',
        startsOn: new Date(`${inDays(20)}T00:00:00.000Z`),
        endsOn: new Date(`${inDays(21)}T00:00:00.000Z`),
        days: 2,
        withDriver: false,
        dailyPrice: 25_000,
        baseAmount: 50_000,
        totalAmount: 50_000,
        depositAmount: 100_000,
        commissionRateBps: 1000,
        respondBy: new Date(Date.now() + 24 * HOUR),
      },
    });

    await as(admin)
      .patch(`/admin/users/${admin.user.id}/status`, { status: 'SUSPENDED', reason: 'Test' })
      .expect(409);
    await as(admin)
      .patch(`/admin/users/${owner.user.id}/status`, { status: 'ACTIVE', reason: 'Rien' })
      .expect(409);
    const suspended = await as(admin)
      .patch(`/admin/users/${owner.user.id}/status`, {
        status: 'SUSPENDED',
        reason: 'Paiements demandés hors de Dohoun',
      })
      .expect(200);
    expect(suspended.body).toMatchObject({
      status: 'SUSPENDED',
      suspensionReason: 'Paiements demandés hors de Dohoun',
      suspendedAt: expect.any(String),
    });
    await as(owner).get('/auth/me').expect(401);
    expect(
      await prisma.booking.findUniqueOrThrow({ where: { id: received.body.id } }),
    ).toMatchObject({ status: 'DECLINED', declineReason: 'OTHER' });
    expect(
      await prisma.booking.findUniqueOrThrow({ where: { id: ownerAsRenter.id } }),
    ).toMatchObject({ status: 'CANCELLED', cancelledBy: 'RENTER' });
    const [declined] = await prisma.notification.findMany({
      where: { userId: renter.user.id, type: 'BOOKING_DECLINED' },
    });
    expect(declined.body).toMatch(/ne peut plus recevoir de réservations/);
    const [notice] = await prisma.notification.findMany({
      where: { userId: owner.user.id, type: 'ACCOUNT_SUSPENDED' },
    });
    expect(notice.body).toContain('Paiements demandés hors de Dohoun');
    await http().get(`/api/v1/listings/${vehicleId}`).expect(404);

    const found = await as(admin)
      .get(`/admin/users?search=${encodeURIComponent(owner.user.email)}`)
      .expect(200);
    expect(found.body.data).toMatchObject([{ id: owner.user.id }]);
    const detail = await as(admin).get(`/admin/users/${owner.user.id}`).expect(200);
    expect(detail.body).toMatchObject({
      status: 'SUSPENDED',
      bookings: { asOwner: { total: 1, active: 0 }, asRenter: { total: 1 } },
      vehicles: { PUBLISHED: 1 },
      ownerCancellations90Days: 0,
    });
    expect(JSON.stringify(detail.body)).not.toMatch(/passwordHash|password_hash/);
    await as(admin)
      .patch(`/admin/users/${owner.user.id}/status`, { status: 'SUSPENDED', reason: 'Encore' })
      .expect(409);

    await as(admin)
      .patch(`/admin/users/${owner.user.id}/status`, {
        status: 'ACTIVE',
        reason: 'Échange avec le loueur',
      })
      .expect(200);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: owner.user.id } })).toMatchObject({
      status: 'ACTIVE',
      suspendedAt: null,
      suspensionReason: null,
    });
    expect(
      await prisma.notification.count({
        where: { userId: owner.user.id, type: 'ACCOUNT_REACTIVATED' },
      }),
    ).toBe(1);
    await http().get(`/api/v1/listings/${vehicleId}`).expect(200);
  });

  it('suspend une annonce avec un motif visible du loueur, puis la rétablit', async () => {
    await prisma.verificationRequest.create({
      data: {
        kind: 'VEHICLE',
        status: 'APPROVED',
        applicantId: owner.user.id,
        vehicleId,
        insuranceExpiresOn: new Date(`${inDays(200)}T00:00:00.000Z`),
        inspectionExpiresOn: new Date(`${inDays(200)}T00:00:00.000Z`),
        reviewedAt: new Date(),
        reviewedById: admin.user.id,
      },
    });
    const search = await as(admin).get('/admin/vehicles?search=rav4').expect(200);
    expect(search.body.data).toMatchObject([
      { id: vehicleId, status: 'PUBLISHED', publisher: { kind: 'OWNER', name: 'Koffi Mensah' } },
    ]);
    await as(admin)
      .post(`/admin/vehicles/${vehicleId}/reinstate`, { reason: 'Vérifié' })
      .expect(409);
    await as(admin).post(`/admin/vehicles/${vehicleId}/suspend`, {}).expect(400);
    const suspended = await as(admin)
      .post(`/admin/vehicles/${vehicleId}/suspend`, { reason: 'Photos d’un autre véhicule' })
      .expect(200);
    expect(suspended.body).toMatchObject({
      status: 'SUSPENDED',
      suspendedByOperator: true,
      suspensionReason: 'Photos d’un autre véhicule',
    });
    await as(admin).post(`/admin/vehicles/${vehicleId}/suspend`, { reason: 'Encore' }).expect(409);
    const [notice] = await prisma.notification.findMany({
      where: { userId: owner.user.id, type: 'VEHICLE_SUSPENDED' },
    });
    expect(notice.body).toContain('Photos d’un autre véhicule');
    await http().get(`/api/v1/listings/${vehicleId}`).expect(404);
    await expect(
      prisma.vehicle.update({ where: { id: vehicleId }, data: { status: 'DRAFT' } }),
    ).rejects.toThrow(/vehicles_operator_suspension_check/);

    const reinstated = await as(admin)
      .post(`/admin/vehicles/${vehicleId}/reinstate`, { reason: 'Photos remplacées' })
      .expect(200);
    expect(reinstated.body).toMatchObject({
      status: 'PUBLISHED',
      suspendedByOperator: false,
      suspensionReason: null,
    });
    expect(
      await prisma.notification.count({
        where: { userId: owner.user.id, type: 'VEHICLE_REINSTATED' },
      }),
    ).toBe(1);
    await http().get(`/api/v1/listings/${vehicleId}`).expect(200);
  });

  it('gère les villes, montre le tableau de bord et filtre le journal d’audit', async () => {
    // Les villes sont des données de référence, gardées entre les tests : remises en l'état à la fin.
    await prisma.city.deleteMany({ where: { name: 'Sèmè-Podji' } });
    const cities = await as(admin).get('/admin/cities').expect(200);
    const before = cities.body.length as number;
    const positions = (cities.body as { id: string; position: number }[]).map(
      ({ id, position }) => ({ id, position }),
    );
    onTestFinished(async () => {
      await prisma.city.deleteMany({ where: { name: 'Sèmè-Podji' } });
      for (const { id, position } of positions) {
        await prisma.city.update({ where: { id }, data: { position } });
      }
    });
    const added = await as(admin).post('/admin/cities', { name: 'Sèmè-Podji' }).expect(201);
    expect(added.body).toMatchObject({
      name: 'Sèmè-Podji',
      slug: 'seme-podji',
      active: true,
      position: before + 1,
    });
    await as(admin).post('/admin/cities', { name: 'Sèmè-Podji' }).expect(409);
    await as(admin).patch(`/admin/cities/${added.body.id}`, {}).expect(400);
    await as(admin).patch(`/admin/cities/${added.body.id}`, { active: false }).expect(200);
    const offered = await http().get('/api/v1/cities').expect(200);
    expect(JSON.stringify(offered.body)).not.toContain('Sèmè-Podji');

    const ids = [added.body.id as string, ...(cities.body as { id: string }[]).map(({ id }) => id)];
    await as(admin)
      .put('/admin/cities/order', { ids: ids.slice(1) })
      .expect(409);
    const ordered = await as(admin).put('/admin/cities/order', { ids }).expect(200);
    expect(ordered.body[0]).toMatchObject({ id: added.body.id, position: 1 });

    const dashboard = await as(admin).get('/admin/dashboard').expect(200);
    expect(dashboard.body).toMatchObject({
      queues: {
        disputes: { count: 0, nextDecisionBy: null, overdue: 0 },
        reviews: { count: 0, oldestAt: null },
      },
      month: { publishedListings: 1, publishedByAgencies: 0 },
    });

    const audit = await as(admin).get('/admin/audit?action=admin.city').expect(200);
    expect(audit.body).toMatchObject({ pageSize: 50, total: 3 });
    expect(audit.body.data[0]).toMatchObject({
      action: 'admin.city.reordered',
      actor: 'Mariam Adjovi',
    });
    const byActor = await as(admin).get(`/admin/audit?actorId=${admin.user.id}`).expect(200);
    expect(byActor.body.total).toBe(3);
    await as(admin).get('/admin/audit?from=pas-une-date').expect(400);
  });
});
