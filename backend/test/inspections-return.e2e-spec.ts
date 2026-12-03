import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { InspectionDeadlinesService } from '../src/inspections/inspection-deadlines.service.js';
import { returnDeadline } from '../src/inspections/inspection-rules.js';
import { InspectionsService } from '../src/inspections/inspections.service.js';
import { PaymentJobs } from '../src/payments/payment-jobs.js';
import { PaymentProvider } from '../src/payments/payment-provider.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { publishedVehicle, randomPhone, verifiedRenter } from './support/bookings.js';
import { FakePaymentProvider } from './support/fake-payment.provider.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import {
  fillInspection,
  inspectionPath,
  jpeg,
  pdf,
  startRental,
  uploadPhoto,
} from './support/inspections.js';
import { resetState } from './support/reset.js';
import { paidBooking } from './support/rentals.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

const HOUR = 3600 * 1000;
const retention = { amount: 25_000, reason: 'DAMAGE', comment: 'Réparation chez le carrossier' };

describe('État des lieux de retour et caution (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let deadlines: InspectionDeadlinesService;
  let owner: Actor;
  let renter: Actor;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());
  const provider = new FakePaymentProvider();
  const sms = new FakeSmsSender();
  const base = (id: string) => inspectionPath(id, 'return');

  // Location en cours, état des lieux de retour rempli (85 498 km), avec ou sans retenue, puis envoyé.
  const returned = async (withRetention = true) => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    await startRental(app, id, owner, renter);
    await fillInspection(app, id, 'return', owner.cookie, {
      odometerKm: 85_498,
      ...(withRetention && { retention }),
    });
    await http()
      .post(`${base(id)}/submit`)
      .set('Cookie', owner.cookie)
      .expect(200);
    return id;
  };

  // Virements de la caution, versement de la retenue d'abord.
  const transfers = async (bookingId: string) =>
    (
      await prisma.transfer.findMany({
        where: { bookingId, reason: { in: ['DEPOSIT_RETURN', 'DEPOSIT_RETENTION'] } },
      })
    ).sort((a, b) => a.kind.localeCompare(b.kind));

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
    deadlines = app.get(InspectionDeadlinesService);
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
    vehicleId = await publishedVehicle(app, {
      ownerUserId: owner.user.id,
      dailyMileageLimitKm: 200,
    });
    provider.clear();
    sms.clear();
    vi.restoreAllMocks();
    vi.spyOn(app.get(PaymentJobs), 'add').mockResolvedValue();
    // Réservations dans 10 jours : l'état des lieux de départ est ouvert pour ces tests.
    Object.assign(app.get(InspectionsService).settings, { opensDaysBefore: 30 });
  });

  it('compare au départ, demande une retenue ; le locataire accepte : location terminée, caution réglée', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    const early = await http().put(base(id)).set('Cookie', owner.cookie).send({}).expect(409);
    expect(early.body.code).toBe('INSPECTION_CLOSED');
    await startRental(app, id, owner, renter);

    await fillInspection(app, id, 'return', owner.cookie, { odometerKm: 85_498 });
    const damaged = await http()
      .post(`${base(id)}/damages`)
      .set('Cookie', owner.cookie)
      .send({ area: 'Portière arrière droite', description: 'Rayure de 15 cm' })
      .expect(201);
    await uploadPhoto(app, id, 'return', owner.cookie, 'DAMAGE', {
      damageId: damaged.body.inspection.damages[0].id,
    }).expect(201);
    await uploadPhoto(app, id, 'return', owner.cookie, 'RETENTION_PROOF', { file: pdf }).expect(
      201,
    );
    const draft = await http()
      .put(base(id))
      .set('Cookie', owner.cookie)
      .send({ retention })
      .expect(200);
    expect(draft.body).toMatchObject({
      kind: 'RETURN',
      editable: true,
      mileage: { includedKm: 1400, drivenKm: 1186 },
      departure: { status: 'SIGNED', odometerKm: 84_312 },
      inspection: {
        depositAmount: 100_000,
        retention: { amount: 25_000, reason: 'DAMAGE', comment: 'Réparation chez le carrossier' },
      },
    });
    expect(draft.body.departure.photos).toHaveLength(8);

    const sent = await http()
      .post(`${base(id)}/submit`)
      .set('Cookie', owner.cookie)
      .expect(200);
    const respondBy = new Date(sent.body.inspection.respondBy as string).getTime();
    expect(Math.abs(respondBy - Date.now() - 48 * HOUR)).toBeLessThan(60_000);
    const [review] = await prisma.notification.findMany({
      where: { userId: renter.user.id, type: 'RETURN_TO_REVIEW' },
    });
    expect(review.link).toBe(`/compte/reservations/${id}/etat-des-lieux/retour`);
    expect(review.body).toMatch(/retenue de 25\s000 FCFA sur votre caution de 100\s000 FCFA/);

    const seen = await http().get(base(id)).set('Cookie', renter.cookie).expect(200);
    expect(seen.body).toMatchObject({ party: 'RENTER', signable: true, contestable: true });
    expect(seen.body.inspection.photos.map((p: { kind: string }) => p.kind)).toContain(
      'RETENTION_PROOF',
    );

    const signed = await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', renter.cookie)
      .send({ version: 1 })
      .expect(200);
    expect(signed.body).toMatchObject({
      bookingStatus: 'COMPLETED',
      signable: false,
      editable: false,
      inspection: { status: 'SIGNED', answerMethod: 'APP' },
    });
    expect(await prisma.booking.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'COMPLETED',
      completedAt: expect.any(Date),
    });
    expect(await transfers(id)).toMatchObject([
      { kind: 'PAYOUT', reason: 'DEPOSIT_RETENTION', amount: 25_000, commissionAmount: 0 },
      { kind: 'REFUND', reason: 'DEPOSIT_RETURN', amount: 75_000, renterId: renter.user.id },
    ]);
    const [done] = await prisma.notification.findMany({
      where: { userId: renter.user.id, type: 'RENTAL_COMPLETED' },
    });
    expect(done.body).toMatch(/75\s000 FCFA de votre caution vous sont rendus sur votre MTN/);
    expect(
      await prisma.auditEvent.findFirst({ where: { action: 'inspection.accepted', targetId: id } }),
    ).toMatchObject({ metadata: { refundAmount: 75_000, retentionAmount: 25_000 } });

    await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', renter.cookie)
      .send({ version: 1 })
      .expect(409);
    await http().put(base(id)).set('Cookie', owner.cookie).send({ notes: 'x' }).expect(409);
    expect(await transfers(id)).toHaveLength(2);
  });

  it('refuse une retenue au-delà de la caution, sans explication, ou un kilométrage en baisse', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    await http()
      .put(inspectionPath(id, 'departure'))
      .set('Cookie', owner.cookie)
      .send({ retention })
      .expect(400);
    await startRental(app, id, owner, renter);
    await http()
      .put(base(id))
      .set('Cookie', owner.cookie)
      .send({ retention: { ...retention, amount: 100_001 } })
      .expect(400);
    await http()
      .put(base(id))
      .set('Cookie', owner.cookie)
      .send({ retention: { amount: 5000, reason: 'FUEL' } })
      .expect(400);
    await http()
      .put(base(id))
      .set('Cookie', owner.cookie)
      .send({ retention: { ...retention, amount: 2500.5 } })
      .expect(400);
    await http().put(base(id)).set('Cookie', renter.cookie).send({ notes: 'x' }).expect(403);

    await fillInspection(app, id, 'return', owner.cookie, { odometerKm: 84_000, retention });
    const lower = await http()
      .post(`${base(id)}/submit`)
      .set('Cookie', owner.cookie)
      .expect(422);
    expect(lower.body.message).toBe(
      'Le kilométrage du retour (84000 km) est inférieur à celui du départ (84312 km).',
    );
    // Une retenue annulée ne laisse rien en base.
    const cleared = await http()
      .put(base(id))
      .set('Cookie', owner.cookie)
      .send({ odometerKm: 84_400, retention: null })
      .expect(200);
    expect(cleared.body.inspection.retention).toBeNull();
    await http()
      .post(`${base(id)}/submit`)
      .set('Cookie', owner.cookie)
      .expect(200);
    await http()
      .post(`${base(id)}/difference`)
      .set('Cookie', renter.cookie)
      .send({ version: 1, comment: 'Le carburant était plein.' })
      .expect(409);
    await http()
      .post(`${inspectionPath(id, 'departure')}/contest`)
      .set('Cookie', renter.cookie)
      .send({ version: 1, comment: 'Non.' })
      .expect(404);
    const noRetention = await http()
      .post(`${base(id)}/contest`)
      .set('Cookie', renter.cookie)
      .send({ version: 1, comment: 'Je conteste.' })
      .expect(409);
    expect(noRetention.body.message).toBe(
      'Aucune retenue n’est demandée : acceptez l’état des lieux.',
    );

    // Sans retenue, signé sur le téléphone du loueur avec le code du locataire.
    await http()
      .post(`${base(id)}/signature-code`)
      .set('Cookie', owner.cookie)
      .expect(200);
    const signed = await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', owner.cookie)
      .send({ version: 1, code: sms.lastCodeFor(renter.user.phone!) })
      .expect(200);
    expect(signed.body.inspection).toMatchObject({ status: 'SIGNED', answerMethod: 'SMS_CODE' });
    expect(await transfers(id)).toMatchObject([
      { kind: 'REFUND', reason: 'DEPOSIT_RETURN', amount: 100_000 },
    ]);
  });

  it('rend tout de suite la part non contestée et garde la retenue contestée', async () => {
    const id = await returned();
    await http()
      .post(`${base(id)}/contest`)
      .set('Cookie', owner.cookie)
      .send({ version: 1, comment: 'Non.' })
      .expect(403);
    await http()
      .post(`${base(id)}/contest`)
      .set('Cookie', renter.cookie)
      .send({ version: 1 })
      .expect(400);
    const contested = await http()
      .post(`${base(id)}/contest`)
      .set('Cookie', renter.cookie)
      .send({ version: 1, comment: 'La rayure était déjà là au départ.' })
      .expect(200);
    expect(contested.body).toMatchObject({
      bookingStatus: 'COMPLETED',
      contestable: false,
      inspection: {
        status: 'CONTESTED',
        answerMethod: 'APP',
        renterComment: 'La rayure était déjà là au départ.',
      },
    });
    expect(await transfers(id)).toMatchObject([
      { kind: 'REFUND', reason: 'DEPOSIT_RETURN', amount: 75_000 },
    ]);
    const [notice] = await prisma.notification.findMany({
      where: { userId: owner.user.id, type: 'RETENTION_CONTESTED' },
    });
    expect(notice.body).toMatch(/« La rayure était déjà là au départ. »/);
    expect(
      await prisma.auditEvent.count({ where: { action: 'inspection.contested', targetId: id } }),
    ).toBe(1);
  });

  it('accepte tacitement sans réponse, avec un rappel 24 h avant', async () => {
    const id = await returned();
    const { respondBy } = await prisma.inspection.findUniqueOrThrow({
      where: { bookingId_kind: { bookingId: id, kind: 'RETURN' } },
    });
    expect(await deadlines.process(id, new Date(respondBy!.getTime() - 25 * HOUR))).toBe(false);
    expect(await deadlines.process(id, new Date(respondBy!.getTime() - 23 * HOUR))).toBe(true);
    expect(await deadlines.process(id, new Date(respondBy!.getTime() - 22 * HOUR))).toBe(false);
    const reminders = await prisma.notification.findMany({
      where: { userId: renter.user.id, type: 'RETURN_RESPONSE_REMINDER' },
    });
    expect(reminders).toHaveLength(1);
    expect(reminders[0].body).toMatch(/avec la retenue de 25\s000 FCFA/);

    expect(await deadlines.sweep(new Date(respondBy!.getTime() + 1000))).toBe(1);
    const state = await http().get(base(id)).set('Cookie', renter.cookie).expect(200);
    expect(state.body).toMatchObject({
      bookingStatus: 'COMPLETED',
      inspection: { status: 'SIGNED', answerMethod: 'TACIT' },
    });
    expect(await transfers(id)).toMatchObject([
      { kind: 'PAYOUT', reason: 'DEPOSIT_RETENTION', amount: 25_000 },
      { kind: 'REFUND', reason: 'DEPOSIT_RETURN', amount: 75_000 },
    ]);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'inspection.accepted_tacitly', targetId: id },
      }),
    ).toBe(1);
    await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', renter.cookie)
      .send({ version: 1 })
      .expect(409);
  });

  it('applique l’acceptation tacite à une réponse arrivée après le délai', async () => {
    const id = await returned();
    await prisma.inspection.update({
      where: { bookingId_kind: { bookingId: id, kind: 'RETURN' } },
      data: { respondBy: new Date(Date.now() - 1000) },
    });
    const late = await http()
      .post(`${base(id)}/contest`)
      .set('Cookie', renter.cookie)
      .send({ version: 1, comment: 'Trop tard ?' })
      .expect(409);
    expect(late.body.message).toMatch(/accepté tacitement/);
    const state = await http().get(base(id)).set('Cookie', renter.cookie).expect(200);
    expect(state.body.inspection).toMatchObject({ status: 'SIGNED', answerMethod: 'TACIT' });
  });

  it('ne règle la caution qu’une fois quand une réponse et le délai arrivent ensemble', async () => {
    const id = await returned();
    const { respondBy } = await prisma.inspection.findUniqueOrThrow({
      where: { bookingId_kind: { bookingId: id, kind: 'RETURN' } },
    });
    const [answer] = await Promise.all([
      http()
        .post(`${base(id)}/sign`)
        .set('Cookie', renter.cookie)
        .send({ version: 1 }),
      deadlines.process(id, new Date(respondBy!.getTime() + 1000)),
    ]);
    expect([200, 409]).toContain(answer.status);
    expect(await transfers(id)).toHaveLength(2);
    expect(
      await prisma.bookingEvent.count({ where: { bookingId: id, toStatus: 'COMPLETED' } }),
    ).toBe(1);
  });

  it('clôt la location et rend toute la caution sans état des lieux de retour', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    await startRental(app, id, owner, renter);
    // Un brouillon ne retient rien.
    await uploadPhoto(app, id, 'return', owner.cookie, 'FRONT', { file: jpeg }).expect(201);
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id } });
    const deadline = returnDeadline(booking.endsOn, deadlines.settings);
    expect(Math.round((deadline.getTime() - booking.endsOn.getTime()) / HOUR)).toBe(71);

    expect(await deadlines.process(id, new Date(deadline.getTime() - 23 * HOUR))).toBe(true);
    expect(await deadlines.process(id, new Date(deadline.getTime() - 22 * HOUR))).toBe(false);
    const [reminder] = await prisma.notification.findMany({
      where: { userId: owner.user.id, type: 'RETURN_INSPECTION_REMINDER' },
    });
    expect(reminder.link).toBe(`/compte/demandes/${id}/etat-des-lieux/retour`);

    expect(await deadlines.sweep(new Date(deadline.getTime() + 1000))).toBe(1);
    expect(await prisma.booking.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'COMPLETED',
    });
    expect(await transfers(id)).toMatchObject([
      { kind: 'REFUND', reason: 'DEPOSIT_RETURN', amount: 100_000 },
    ]);
    const [closed] = await prisma.notification.findMany({
      where: { userId: renter.user.id, type: 'RENTAL_COMPLETED' },
    });
    expect(closed.body).toMatch(/votre caution de 100\s000 FCFA vous est rendue/);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'booking.closed_without_return', targetId: id },
      }),
    ).toBe(1);
    expect(await deadlines.sweep(new Date(deadline.getTime() + 2000))).toBe(0);
  });
});
