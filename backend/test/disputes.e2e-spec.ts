import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { DisputesService } from '../src/disputes/disputes.service.js';
import { InspectionsService } from '../src/inspections/inspections.service.js';
import { PaymentJobs } from '../src/payments/payment-jobs.js';
import { PaymentProvider } from '../src/payments/payment-provider.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RateLimiter } from '../src/redis/rate-limiter.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { day, inDays, publishedVehicle, randomPhone, verifiedRenter } from './support/bookings.js';
import { FakePaymentProvider } from './support/fake-payment.provider.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { fillInspection, inspectionPath, jpeg, startRental } from './support/inspections.js';
import { resetState } from './support/reset.js';
import { agencyTeam, paidBooking } from './support/rentals.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

const HOUR = 3600 * 1000;
const retention = { amount: 25_000, reason: 'DAMAGE', comment: 'Réparation chez le carrossier' };

// Litiges (CU-LIT-01, CU-LIT-02) : 157 500 FCFA de location à 10 % de commission, 100 000 FCFA de
// caution ; le versement au départ est de 141 750 FCFA (frais à la charge de la plateforme).
describe('Litiges (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Actor;
  let renter: Actor;
  let admin: Actor;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());
  const provider = new FakePaymentProvider();
  const sms = new FakeSmsSender();
  const returnPath = (id: string) => inspectionPath(id, 'return');

  const inProgress = async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    await startRental(app, id, owner, renter);
    return id;
  };

  // État des lieux de retour envoyé, avec ou sans retenue.
  const submitReturn = async (id: string, withRetention = true) => {
    await fillInspection(app, id, 'return', owner.cookie, {
      odometerKm: 85_498,
      ...(withRetention && { retention }),
    });
    await http()
      .post(`${returnPath(id)}/submit`)
      .set('Cookie', owner.cookie)
      .expect(200);
  };

  const open = (id: string, actor: Actor, reason: string, description = 'Le véhicule a calé.') =>
    http()
      .post(`/api/v1/bookings/${id}/disputes`)
      .set('Cookie', actor.cookie)
      .field('reason', reason)
      .field('description', description);

  const decide = (disputeId: string, body: Record<string, unknown>) =>
    http()
      .post(`/api/v1/admin/disputes/${disputeId}/decision`)
      .set('Cookie', admin.cookie)
      .send({ decision: 'Explication de la décision.', ...body });

  const transfersOf = (bookingId: string) =>
    prisma.transfer.findMany({ where: { bookingId }, orderBy: [{ createdAt: 'asc' }] });
  const departurePayout = (bookingId: string) =>
    prisma.transfer.findFirstOrThrow({ where: { bookingId, reason: 'DEPARTURE' } });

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
    vehicleId = await publishedVehicle(app, {
      ownerUserId: owner.user.id,
      dailyMileageLimitKm: 200,
    });
    provider.clear();
    sms.clear();
    vi.restoreAllMocks();
    vi.spyOn(app.get(PaymentJobs), 'add').mockResolvedValue();
    Object.assign(app.get(InspectionsService).settings, { opensDaysBefore: 30 });
  });

  it('ouvre un litige pendant la location, un seul à la fois ; les versements attendent ; retrait', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    const early = await http()
      .get(`/api/v1/bookings/${id}/disputes`)
      .set('Cookie', renter.cookie)
      .expect(200);
    expect(early.body).toMatchObject({ canOpen: { reasons: [] }, disputes: [] });
    await open(id, renter, 'VEHICLE_PROBLEM').expect(409);

    await startRental(app, id, owner, renter);
    expect(await departurePayout(id)).toMatchObject({ amount: 141_750 });
    const outsider = await createUser(app);
    await open(id, outsider, 'OTHER').expect(404);
    await open(id, renter, 'DEPOSIT').expect(400);
    await open(id, renter, 'RENTER_NO_SHOW').expect(409);

    const opened = await open(id, renter, 'VEHICLE_PROBLEM', 'Panne de démarreur le 2e jour.')
      .attach('files', jpeg, { filename: 'panne.jpg', contentType: 'image/jpeg' })
      .expect(201);
    expect(opened.body).toMatchObject({
      reference: expect.stringMatching(/^LIT-[0-9A-Z]{6}$/),
      reason: 'VEHICLE_PROBLEM',
      status: 'OPEN',
      openedBy: 'RENTER',
      automatic: false,
      canWrite: true,
      canWithdraw: true,
      decision: null,
      messages: [{ authorRole: 'RENTER', mine: true, body: 'Panne de démarreur le 2e jour.' }],
    });
    expect(opened.body.messages[0].files).toHaveLength(1);
    const disputeId = opened.body.id as string;
    expect(
      new Date(opened.body.respondBy as string).getTime() - Date.now() - 48 * HOUR,
    ).toBeLessThan(60_000);
    expect(await departurePayout(id)).toMatchObject({ status: 'WAITING', waitingFor: 'DISPUTE' });
    const [notice] = await prisma.notification.findMany({
      where: { userId: owner.user.id, type: 'DISPUTE_OPENED' },
    });
    expect(notice.link).toBe(`/compte/demandes/${id}/litige`);
    expect(notice.body).toMatch(/Véhicule non conforme ou en panne/);

    const again = await open(id, owner, 'LATE_RETURN').expect(409);
    expect(again.body.code).toBe('DISPUTE_ALREADY_OPEN');
    const seen = await http()
      .get(`/api/v1/bookings/${id}/disputes`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(seen.body.canOpen).toMatchObject({ reasons: [], refusal: expect.any(String) });
    expect(seen.body.disputes[0]).toMatchObject({ id: disputeId, canWithdraw: false });
    await http().get(`/api/v1/disputes/${disputeId}`).set('Cookie', outsider.cookie).expect(404);
    await http().get(`/api/v1/disputes/${disputeId}`).set('Cookie', admin.cookie).expect(200);

    const replied = await http()
      .post(`/api/v1/disputes/${disputeId}/messages`)
      .set('Cookie', owner.cookie)
      .field('body', 'Le démarreur fonctionnait au départ.')
      .expect(200);
    expect(replied.body).toMatchObject({ status: 'IN_REVIEW', respondedAt: expect.any(String) });
    expect(
      await prisma.notification.count({
        where: { userId: renter.user.id, type: 'DISPUTE_MESSAGE' },
      }),
    ).toBe(1);

    await http()
      .post(`/api/v1/disputes/${disputeId}/withdraw`)
      .set('Cookie', owner.cookie)
      .expect(403);
    const withdrawn = await http()
      .post(`/api/v1/disputes/${disputeId}/withdraw`)
      .set('Cookie', renter.cookie)
      .expect(200);
    expect(withdrawn.body).toMatchObject({ status: 'WITHDRAWN', canWrite: false });
    // Le loueur n'a pas de compte de versement : le versement l'attend de nouveau.
    expect(await departurePayout(id)).toMatchObject({
      status: 'WAITING',
      waitingFor: 'PAYOUT_ACCOUNT',
      amount: 141_750,
    });
    const closed = await http()
      .post(`/api/v1/disputes/${disputeId}/messages`)
      .set('Cookie', renter.cookie)
      .field('body', 'Encore une chose.')
      .expect(409);
    expect(closed.body.code).toBe('DISPUTE_CLOSED');
    await open(id, owner, 'LATE_RETURN').expect(201);
  });

  it('passe en analyse sans réponse dans le délai', async () => {
    const id = await inProgress();
    const { body } = await open(id, owner, 'LATE_RETURN').expect(201);
    // Litige du loueur : les versements ne sont pas retenus.
    expect(await departurePayout(id)).toMatchObject({ waitingFor: 'PAYOUT_ACCOUNT' });
    const disputes = app.get(DisputesService);
    expect(await disputes.sweep(new Date(Date.now() + 47 * HOUR))).toBe(0);
    expect(await disputes.sweep(new Date(Date.now() + 49 * HOUR))).toBe(1);
    expect(await prisma.dispute.findUniqueOrThrow({ where: { id: body.id } })).toMatchObject({
      status: 'IN_REVIEW',
      reviewStartedAt: expect.any(Date),
      respondedAt: null,
    });
  });

  it('contestation d’une retenue : litige automatique, puis partage de la caution', async () => {
    const id = await inProgress();
    await submitReturn(id);
    await http()
      .post(`${returnPath(id)}/contest`)
      .set('Cookie', renter.cookie)
      .send({ version: 1, comment: 'La rayure était déjà là.' })
      .expect(200);
    const dispute = await prisma.dispute.findFirstOrThrow({ where: { bookingId: id } });
    expect(dispute).toMatchObject({
      reason: 'DEPOSIT',
      automatic: true,
      openedBy: 'RENTER',
      status: 'OPEN',
      contestedAmount: 25_000,
    });
    expect(await departurePayout(id)).toMatchObject({ status: 'WAITING', waitingFor: 'DISPUTE' });
    const [contested] = await prisma.notification.findMany({
      where: { userId: owner.user.id, type: 'RETENTION_CONTESTED' },
    });
    expect(contested.body).toContain(dispute.reference);

    await http()
      .get(`/api/v1/admin/disputes/${dispute.id}`)
      .set('Cookie', renter.cookie)
      .expect(403);
    const dossier = await http()
      .get(`/api/v1/admin/disputes/${dispute.id}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(dossier.body.limits).toMatchObject({
      noShow: false,
      depositHeld: 25_000,
      maxRenterRefund: 157_500,
      heldPayoutAmount: 141_750,
      suggested: { depositToOwnerAmount: 0, renterRefundAmount: 0 },
    });
    expect(dossier.body.inspections.map((i: { kind: string }) => i.kind)).toEqual([
      'DEPARTURE',
      'RETURN',
    ]);
    const queue = await http()
      .get('/api/v1/admin/disputes?state=open')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(queue.body).toMatchObject({ total: 1, data: [{ id: dispute.id, overdue: false }] });

    await http()
      .post(`/api/v1/admin/disputes/${dispute.id}/preview`)
      .set('Cookie', admin.cookie)
      .send({ depositToOwnerAmount: 30_000, renterRefundAmount: 0 })
      .expect(400);
    const preview = await http()
      .post(`/api/v1/admin/disputes/${dispute.id}/preview`)
      .set('Cookie', admin.cookie)
      .send({ depositToOwnerAmount: 10_000, renterRefundAmount: 0 })
      .expect(200);
    expect(preview.body).toMatchObject({
      depositToOwnerAmount: 10_000,
      depositToRenterAmount: 15_000,
    });
    expect(await prisma.dispute.findUniqueOrThrow({ where: { id: dispute.id } })).toMatchObject({
      status: 'OPEN',
    });

    const decided = await decide(dispute.id, {
      depositToOwnerAmount: 10_000,
      renterRefundAmount: 0,
    }).expect(200);
    expect(decided.body.dispute).toMatchObject({
      status: 'RESOLVED',
      decision: { depositToOwnerAmount: 10_000, depositToRenterAmount: 15_000 },
    });
    expect(await transfersOf(id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: 'DEPOSIT_RETURN', amount: 75_000 }),
        expect.objectContaining({ reason: 'DEPOSIT_RETURN', amount: 15_000 }),
        expect.objectContaining({ reason: 'DEPOSIT_RETENTION', grossAmount: 10_000 }),
        expect.objectContaining({ reason: 'DEPARTURE', waitingFor: 'PAYOUT_ACCOUNT' }),
      ]),
    );
    const read = await http()
      .get(`/api/v1/disputes/${dispute.id}`)
      .set('Cookie', renter.cookie)
      .expect(200);
    expect(read.body.decision).toMatchObject({
      text: 'Explication de la décision.',
      commissionRefundAmount: null,
      ownerDebtAmount: null,
    });
    expect(await prisma.notification.count({ where: { type: 'DISPUTE_RESOLVED' } })).toBe(2);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'dispute.resolved', targetId: dispute.id },
      }),
    ).toBe(1);

    const twice = await decide(dispute.id, {
      depositToOwnerAmount: 0,
      renterRefundAmount: 0,
    }).expect(409);
    expect(twice.body.code).toBe('DISPUTE_CLOSED');
    await http()
      .post(`/api/v1/disputes/${dispute.id}/withdraw`)
      .set('Cookie', renter.cookie)
      .expect(409);
  });

  it('remboursement sur le prix : commission rendue, versement retenu réduit, sinon dette', async () => {
    const id = await inProgress();
    const { body } = await open(id, renter, 'VEHICLE_PROBLEM').expect(201);
    await decide(body.id, { depositToOwnerAmount: 0, renterRefundAmount: 52_500 }).expect(200);
    expect(await prisma.dispute.findUniqueOrThrow({ where: { id: body.id } })).toMatchObject({
      renterRefundAmount: 52_500,
      commissionRefundAmount: 5_250,
      payoutReductionAmount: 47_250,
      ownerDebtAmount: 0,
    });
    expect(await departurePayout(id)).toMatchObject({
      amount: 94_500,
      withheldAmount: 47_250,
      waitingFor: 'PAYOUT_ACCOUNT',
    });
    expect(
      await prisma.transfer.findFirstOrThrow({
        where: { bookingId: id, reason: 'DISPUTE_REFUND' },
      }),
    ).toMatchObject({ kind: 'REFUND', amount: 52_500, renterId: renter.user.id });
    const ledger = await prisma.ledgerEntry.findMany({
      where: { bookingId: id, type: { in: ['COMMISSION_REFUND', 'DEBT', 'DEBT_SETTLED'] } },
    });
    expect(ledger).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'COMMISSION_REFUND', amount: 5_250 }),
        expect.objectContaining({ type: 'DEBT', amount: 47_250 }),
        expect.objectContaining({ type: 'DEBT_SETTLED', amount: 47_250 }),
      ]),
    );

    // Second litige, le versement est déjà parti : la part du loueur devient une dette.
    await prisma.transfer.updateMany({
      where: { bookingId: id, reason: 'DEPARTURE' },
      data: {
        status: 'SUCCEEDED',
        waitingFor: null,
        network: 'MTN',
        phone: owner.user.phone!,
        providerReference: 'TR-0001',
        completedAt: new Date(),
      },
    });
    const second = await open(id, renter, 'OTHER', 'Clim en panne.').expect(201);
    const dossier = await http()
      .get(`/api/v1/admin/disputes/${second.body.id}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(dossier.body.limits).toMatchObject({ maxRenterRefund: 105_000, heldPayoutAmount: 0 });
    await decide(second.body.id, { depositToOwnerAmount: 0, renterRefundAmount: 105_001 }).expect(
      400,
    );
    await decide(second.body.id, { depositToOwnerAmount: 0, renterRefundAmount: 20_000 }).expect(
      200,
    );
    expect(await prisma.dispute.findUniqueOrThrow({ where: { id: second.body.id } })).toMatchObject(
      { commissionRefundAmount: 2_000, payoutReductionAmount: 0, ownerDebtAmount: 18_000 },
    );
    const [owed] = await prisma.notification.findMany({
      where: { userId: owner.user.id, type: 'DISPUTE_RESOLVED' },
      orderBy: { createdAt: 'desc' },
    });
    expect(owed.body).toMatch(/18\s000 FCFA seront retenus sur vos prochains versements/);
  });

  it('litige du loueur : toute la caution attend la décision ; son retrait la règle', async () => {
    const id = await inProgress();
    const { body } = await open(id, owner, 'LATE_RETURN', 'Rendu avec un jour de retard.').expect(
      201,
    );
    await submitReturn(id);
    await http()
      .post(`${returnPath(id)}/sign`)
      .set('Cookie', renter.cookie)
      .send({ version: 1 })
      .expect(200);
    expect(await prisma.booking.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'COMPLETED',
    });
    expect(
      await prisma.transfer.count({
        where: { bookingId: id, reason: { in: ['DEPOSIT_RETURN', 'DEPOSIT_RETENTION'] } },
      }),
    ).toBe(0);
    const [done] = await prisma.notification.findMany({
      where: { userId: renter.user.id, type: 'RENTAL_COMPLETED' },
    });
    expect(done.body).toContain(`jusqu’à la décision sur le litige ${body.reference as string}`);

    await http()
      .post(`/api/v1/disputes/${body.id}/withdraw`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(await transfersOf(id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: 'DEPOSIT_RETENTION', grossAmount: 25_000 }),
        expect.objectContaining({ reason: 'DEPOSIT_RETURN', amount: 75_000 }),
      ]),
    );
  });

  it('une contestation rejoint le litige du loueur, qui ne peut plus le retirer', async () => {
    const id = await inProgress();
    const { body } = await open(id, owner, 'OTHER', 'Intérieur très sale.').expect(201);
    await submitReturn(id);
    await http()
      .post(`${returnPath(id)}/contest`)
      .set('Cookie', renter.cookie)
      .send({ version: 1, comment: 'Rendu propre.' })
      .expect(200);
    const dispute = await prisma.dispute.findUniqueOrThrow({
      where: { id: body.id },
      include: { messages: true },
    });
    expect(dispute).toMatchObject({ status: 'OPEN', contestedAmount: 25_000, openedBy: 'OWNER' });
    expect(dispute.messages).toHaveLength(2);
    expect(await prisma.dispute.count({ where: { bookingId: id } })).toBe(1);
    expect(await prisma.transfer.count({ where: { bookingId: id, kind: 'REFUND' } })).toBe(0);
    expect(await departurePayout(id)).toMatchObject({ waitingFor: 'DISPUTE' });

    await http()
      .post(`/api/v1/disputes/${body.id}/withdraw`)
      .set('Cookie', owner.cookie)
      .expect(409);
    const dossier = await http()
      .get(`/api/v1/admin/disputes/${body.id}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(dossier.body.limits).toMatchObject({ depositHeld: 100_000 });
  });

  it('locataire absent : réservation annulée, reste du prix versé au loueur, caution rendue', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    await open(id, owner, 'RENTER_NO_SHOW', 'Personne au rendez-vous.').expect(409);
    await prisma.booking.update({
      where: { id },
      data: { startsOn: day(inDays(-1)), endsOn: day(inDays(5)) },
    });
    await open(id, renter, 'OTHER').expect(409);
    await open(id, owner, 'VEHICLE_PROBLEM').expect(409);
    const { body } = await open(id, owner, 'RENTER_NO_SHOW', 'Personne au rendez-vous.').expect(
      201,
    );
    const dossier = await http()
      .get(`/api/v1/admin/disputes/${body.id}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(dossier.body.limits).toMatchObject({
      noShow: true,
      depositHeld: 100_000,
      suggested: { depositToOwnerAmount: 0, renterRefundAmount: 78_750 },
    });

    await decide(body.id, { depositToOwnerAmount: 0, renterRefundAmount: 78_750 }).expect(200);
    expect(await prisma.booking.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'CANCELLED',
      cancelReason: 'RENTER_NO_SHOW',
      renterRefundAmount: 178_750,
      retainedAmount: 78_750,
      retainedCommissionAmount: 7_875,
    });
    expect(await prisma.dispute.findUniqueOrThrow({ where: { id: body.id } })).toMatchObject({
      ownerPayoutAmount: 70_875,
      commissionRefundAmount: 0,
      ownerDebtAmount: 0,
    });
    expect(await transfersOf(id)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: 'DISPUTE_PAYOUT',
          grossAmount: 78_750,
          commissionAmount: 7_875,
        }),
        expect.objectContaining({ reason: 'DISPUTE_REFUND', amount: 78_750 }),
        expect.objectContaining({ reason: 'DEPOSIT_RETURN', amount: 100_000 }),
      ]),
    );
    expect(await prisma.vehicleUnavailability.count({ where: { bookingId: id } })).toBe(0);
  });

  it('réserve les litiges aux parties : le chauffeur et l’opératrice d’un autre rôle n’y ont pas accès', async () => {
    const holder = await createUser(app, {
      roles: ['OWNER'],
      firstName: 'Afi',
      lastName: 'Dossou',
    });
    const { agency, manager, driver } = await agencyTeam(app, holder);
    const agencyVehicle = await publishedVehicle(app, { agencyId: agency.id, ownerUserId: null });
    const id = await paidBooking(app, provider, { renter, manager, vehicleId: agencyVehicle });
    await startRental(app, id, manager, renter);

    await http().get(`/api/v1/bookings/${id}/disputes`).set('Cookie', driver.cookie).expect(404);
    await open(id, driver, 'OTHER').expect(404);
    const { body } = await open(id, manager, 'LATE_RETURN').expect(201);
    expect(body).toMatchObject({ openedBy: 'OWNER' });
    await http().get(`/api/v1/disputes/${body.id}`).set('Cookie', driver.cookie).expect(404);
    await http().get(`/api/v1/disputes/${body.id}`).set('Cookie', holder.cookie).expect(200);
    await http().get('/api/v1/admin/disputes').set('Cookie', manager.cookie).expect(403);
    await http().get(`/api/v1/admin/disputes/${body.id}`).set('Cookie', renter.cookie).expect(403);
  });

  it('limite les messages à 30 par heure', async () => {
    const id = await inProgress();
    const { body } = await open(id, renter, 'OTHER').expect(201);
    const limiter = app.get(RateLimiter);
    // L'ouverture compte pour un message.
    for (let i = 0; i < 29; i++) await limiter.consume(`disputes:user:${renter.user.id}`, 30, 3600);
    await http()
      .post(`/api/v1/disputes/${body.id}/messages`)
      .set('Cookie', renter.cookie)
      .field('body', 'Encore un message.')
      .expect(429);
    expect(await prisma.disputeMessage.count({ where: { disputeId: body.id } })).toBe(1);
  });

  it('une seule décision quand deux arrivent ensemble', async () => {
    const id = await inProgress();
    const { body } = await open(id, renter, 'VEHICLE_PROBLEM').expect(201);
    const answers = await Promise.all([
      decide(body.id, { depositToOwnerAmount: 0, renterRefundAmount: 20_000 }),
      decide(body.id, { depositToOwnerAmount: 0, renterRefundAmount: 30_000 }),
    ]);
    expect(answers.map((answer) => answer.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(answers.find((answer) => answer.status === 409)?.body.code).toBe('DISPUTE_CLOSED');
    expect(
      await prisma.transfer.count({ where: { bookingId: id, reason: 'DISPUTE_REFUND' } }),
    ).toBe(1);
    expect(await prisma.notification.count({ where: { type: 'DISPUTE_RESOLVED' } })).toBe(2);
  });
});
