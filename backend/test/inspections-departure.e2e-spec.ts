import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { BookingCancellationService } from '../src/bookings/booking-cancellation.service.js';
import { configureApp } from '../src/configure-app.js';
import { INSPECTION_POLICY } from '../src/inspections/inspection-rules.js';
import { InspectionsService } from '../src/inspections/inspections.service.js';
import { PaymentJobs } from '../src/payments/payment-jobs.js';
import { PaymentProvider } from '../src/payments/payment-provider.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { publishedVehicle, randomPhone, verifiedRenter } from './support/bookings.js';
import { FakePaymentProvider } from './support/fake-payment.provider.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { clearRateLimits, resetState } from './support/reset.js';
import { agencyTeam, paidBooking } from './support/rentals.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
const pdf = Buffer.from('%PDF-1.7\n%%EOF');

describe('État des lieux de départ (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let inspections: InspectionsService;
  let cancellations: BookingCancellationService;
  let owner: Actor;
  let renter: Actor;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());
  const provider = new FakePaymentProvider();
  const sms = new FakeSmsSender();
  const base = (id: string) => `/api/v1/bookings/${id}/inspections/departure`;

  const upload = (id: string, cookie: string, kind: string, file = jpeg, damageId?: string) => {
    const req = http()
      .post(`${base(id)}/files`)
      .set('Cookie', cookie)
      .field('kind', kind)
      .attach('file', file, 'photo.jpg');
    return damageId ? req.field('damageId', damageId) : req;
  };

  // Les 8 vues, les relevés et un dégât déjà présent avec sa photo.
  const fill = async (id: string, cookie = owner.cookie) => {
    for (const view of INSPECTION_POLICY.requiredViews) {
      await upload(id, cookie, view).expect(201);
    }
    await http()
      .put(base(id))
      .set('Cookie', cookie)
      .send({
        odometerKm: 84_312,
        fuelLevel: 'THREE_QUARTERS',
        cleanliness: 'CLEAN',
        equipment: ['SPARE_WHEEL', 'JACK', 'SPARE_WHEEL'],
      })
      .expect(200);
    const damaged = await http()
      .post(`${base(id)}/damages`)
      .set('Cookie', cookie)
      .send({ area: 'Pare-chocs arrière', description: 'Rayure de 10 cm, côté droit' })
      .expect(201);
    await upload(id, cookie, 'DAMAGE', jpeg, damaged.body.inspection.damages[0].id).expect(201);
  };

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
    inspections = app.get(InspectionsService);
    cancellations = app.get(BookingCancellationService);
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
    vi.spyOn(app.get(PaymentJobs), 'add').mockResolvedValue();
    // Réservations dans 10 jours : la période de l'état des lieux est ouverte pour ces tests.
    Object.assign(inspections.settings, { opensDaysBefore: 30, notProvidedAfterHour: 12 });
    Object.assign(cancellations.inspectionSettings, { notProvidedAfterHour: 12 });
  });

  it('le loueur remplit et envoie, le locataire signe : la location démarre et le versement part', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    await fill(id);
    // Pas encore envoyé : le locataire ne le voit pas.
    const hidden = await http().get(base(id)).set('Cookie', renter.cookie).expect(200);
    expect(hidden.body).toMatchObject({ party: 'RENTER', inspection: null, signable: false });

    const sent = await http()
      .post(`${base(id)}/submit`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(sent.body).toMatchObject({
      editable: false,
      signable: true,
      renterPhone: expect.stringMatching(/^\+229 01 97 •• •• \d\d$/),
      inspection: {
        status: 'SUBMITTED',
        version: 1,
        odometerKm: 84_312,
        equipment: ['SPARE_WHEEL', 'JACK'],
        missing: [],
        submittedBy: 'Koffi M.',
      },
    });
    const [toSign] = await prisma.notification.findMany({
      where: { userId: renter.user.id, type: 'INSPECTION_TO_SIGN' },
    });
    expect(toSign.link).toBe(`/compte/reservations/${id}/etat-des-lieux/depart`);

    const seen = await http().get(base(id)).set('Cookie', renter.cookie).expect(200);
    expect(seen.body.inspection.photos).toHaveLength(8);
    expect(seen.body.inspection.photos[0]).toMatchObject({
      kind: 'FRONT',
      url: expect.stringMatching(/expires=300$/),
      takenAt: expect.any(String),
    });
    expect(seen.body.inspection.damages[0]).toMatchObject({
      area: 'Pare-chocs arrière',
      photos: [{ kind: 'DAMAGE' }],
    });

    const signed = await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', renter.cookie)
      .send({ version: 1 })
      .expect(200);
    expect(signed.body).toMatchObject({
      bookingStatus: 'IN_PROGRESS',
      signable: false,
      inspection: { status: 'SIGNED', answerMethod: 'APP', answeredAt: expect.any(String) },
    });
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id } });
    expect(booking).toMatchObject({ status: 'IN_PROGRESS', startedAt: expect.any(Date) });
    const payouts = await prisma.transfer.findMany({ where: { bookingId: id, kind: 'PAYOUT' } });
    expect(payouts).toMatchObject([
      { reason: 'DEPARTURE', amount: 141_750, commissionAmount: 15_750 },
    ]);
    expect(
      await prisma.notification.count({ where: { type: 'RENTAL_STARTED', bookingId: undefined } }),
    ).toBe(2);
    expect(
      await prisma.auditEvent.count({ where: { action: 'inspection.signed', targetId: id } }),
    ).toBe(1);

    // Signé : plus rien ne change, et pas de second versement.
    await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', renter.cookie)
      .send({ version: 1 })
      .expect(409);
    await http().put(base(id)).set('Cookie', owner.cookie).send({ odometerKm: 1 }).expect(409);
    await upload(id, owner.cookie, 'EXTRA').expect(409);
    expect(await prisma.transfer.count({ where: { bookingId: id, kind: 'PAYOUT' } })).toBe(1);
  });

  it('exige les 8 vues, les relevés et une photo par dégât', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    for (const view of INSPECTION_POLICY.requiredViews.slice(0, 7)) {
      await upload(id, owner.cookie, view).expect(201);
    }
    await http()
      .post(`${base(id)}/damages`)
      .set('Cookie', owner.cookie)
      .send({ area: 'Rétroviseur gauche', description: 'Fissuré' })
      .expect(201);
    const res = await http()
      .post(`${base(id)}/submit`)
      .set('Cookie', owner.cookie)
      .expect(422);
    expect(res.body.code).toBe('INSPECTION_INCOMPLETE');
    expect(res.body.message).toBe(
      'Il manque : photo coffre, kilométrage, carburant, propreté, photo du dégât « Rétroviseur gauche ».',
    );
  });

  it('remplace une vue reprise et refuse ce qui n’est pas une photo', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    await upload(id, owner.cookie, 'FRONT').expect(201);
    const again = await upload(id, owner.cookie, 'FRONT').expect(201);
    expect(
      again.body.inspection.photos.filter((p: { kind: string }) => p.kind === 'FRONT'),
    ).toHaveLength(1);
    await upload(id, owner.cookie, 'EXTRA').expect(201);
    await upload(id, owner.cookie, 'EXTRA').expect(201);
    await upload(id, owner.cookie, 'BACK', pdf).expect(400);
    await upload(id, owner.cookie, 'BACK', Buffer.from('bonjour')).expect(400);
    await upload(id, owner.cookie, 'RETENTION_PROOF', pdf).expect(400);
    await upload(id, owner.cookie, 'DAMAGE').expect(400);
    const state = await http().get(base(id)).set('Cookie', owner.cookie).expect(200);
    expect(state.body.inspection.photos).toHaveLength(3);
    expect(await prisma.inspectionFile.count()).toBe(3);

    const removed = await http()
      .delete(`${base(id)}/files/${state.body.inspection.photos[0].id}`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(removed.body.inspection.missing).toContain('FRONT');
  });

  it('renvoie l’état des lieux au loueur quand le locataire signale une différence', async () => {
    const outsider = await createUser(app, { roles: ['RENTER', 'OWNER'] });
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    await fill(id);
    await http()
      .post(`${base(id)}/submit`)
      .set('Cookie', owner.cookie)
      .expect(200);
    await http().get(base(id)).set('Cookie', outsider.cookie).expect(404);
    await http().put(base(id)).set('Cookie', renter.cookie).send({ odometerKm: 1 }).expect(403);
    await http()
      .post(`${base(id)}/difference`)
      .set('Cookie', owner.cookie)
      .send({ version: 1, comment: 'Non' })
      .expect(403);

    const reported = await http()
      .post(`${base(id)}/difference`)
      .set('Cookie', renter.cookie)
      .send({ version: 1, comment: 'Le rétroviseur gauche est fissuré.' })
      .expect(200);
    expect(reported.body.inspection).toMatchObject({
      status: 'DRAFT',
      version: 1,
      remarks: [
        {
          kind: 'DIFFERENCE',
          version: 1,
          text: 'Le rétroviseur gauche est fissuré.',
          author: 'Rodrigue A.',
        },
      ],
    });
    const [difference] = await prisma.notification.findMany({
      where: { userId: owner.user.id, type: 'INSPECTION_DIFFERENCE' },
    });
    expect(difference.body).toMatch(/« Le rétroviseur gauche est fissuré. »/);

    await http()
      .post(`${base(id)}/submit`)
      .set('Cookie', owner.cookie)
      .expect(200);
    const stale = await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', renter.cookie)
      .send({ version: 1 })
      .expect(409);
    expect(stale.body.code).toBe('INSPECTION_CHANGED');

    // Le loueur peut aussi rouvrir avant la signature.
    await http()
      .post(`${base(id)}/reopen`)
      .set('Cookie', owner.cookie)
      .expect(200);
    await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', renter.cookie)
      .send({ version: 2 })
      .expect(409);
    await http()
      .post(`${base(id)}/submit`)
      .set('Cookie', owner.cookie)
      .expect(200);
    await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', renter.cookie)
      .send({ version: 3 })
      .expect(200);
  });

  it('fait signer le locataire sur le téléphone du loueur avec un code SMS', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    await fill(id);
    await http()
      .post(`${base(id)}/signature-code`)
      .set('Cookie', owner.cookie)
      .expect(409);
    await http()
      .post(`${base(id)}/submit`)
      .set('Cookie', owner.cookie)
      .expect(200);
    const sent = await http()
      .post(`${base(id)}/signature-code`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(sent.body.message).toMatch(/^Code envoyé au locataire, au \+229 01 97 •• •• \d\d\.$/);
    expect(sms.sent.at(-1)).toMatchObject({
      to: renter.user.phone,
      message: expect.stringMatching(/signer l'état des lieux/),
    });

    await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', owner.cookie)
      .send({ version: 1 })
      .expect(400);
    await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', owner.cookie)
      .send({ version: 1, code: '000000' })
      .expect(400);
    const signed = await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', owner.cookie)
      .send({ version: 1, code: sms.lastCodeFor(renter.user.phone!) })
      .expect(200);
    expect(signed.body.inspection).toMatchObject({ status: 'SIGNED', answerMethod: 'SMS_CODE' });
  });

  it('laisse le chauffeur affecté faire l’état des lieux d’une agence', async () => {
    const { agency, manager, driver } = await agencyTeam(app, owner);
    const other = await agencyTeam(app, await createUser(app));
    const agencyVehicle = await publishedVehicle(app, { ownerUserId: null, agencyId: agency.id });
    const id = await paidBooking(app, provider, {
      renter,
      manager,
      vehicleId: agencyVehicle,
      withDriver: true,
      expectedTotalAmount: 227_500,
    });
    await prisma.booking.update({ where: { id }, data: { driverId: driver.user.id } });
    await clearRateLimits(app);
    await fill(id, driver.cookie);
    await http().get(base(id)).set('Cookie', other.driver.cookie).expect(404);
    await http().get(base(id)).set('Cookie', other.manager.cookie).expect(404);
    const sent = await http()
      .post(`${base(id)}/submit`)
      .set('Cookie', driver.cookie)
      .expect(200);
    expect(sent.body).toMatchObject({ party: 'DRIVER', inspection: { submittedBy: 'Sèna H.' } });
    await http()
      .post(`${base(id)}/sign`)
      .set('Cookie', renter.cookie)
      .send({ version: 1 })
      .expect(200);
    const [payout] = await prisma.transfer.findMany({ where: { bookingId: id, kind: 'PAYOUT' } });
    expect(payout).toMatchObject({ agencyId: agency.id, reason: 'DEPARTURE' });
  });

  it('reste fermé avant la veille du départ', async () => {
    Object.assign(inspections.settings, { opensDaysBefore: 1 });
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    const state = await http().get(base(id)).set('Cookie', owner.cookie).expect(200);
    expect(state.body).toMatchObject({ editable: false, inspection: null });
    const res = await http()
      .put(base(id))
      .set('Cookie', owner.cookie)
      .send({ odometerKm: 1 })
      .expect(409);
    expect(res.body).toMatchObject({
      code: 'INSPECTION_CLOSED',
      message: expect.stringMatching(/^L’état des lieux de départ s’ouvre le /),
    });
  });

  it('laisse le locataire déclarer le véhicule non remis, sauf si l’état des lieux est envoyé', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    const declare = (bookingId: string) =>
      http().post(`/api/v1/bookings/mine/${bookingId}/not-provided`).set('Cookie', renter.cookie);
    const early = await declare(id).expect(409);
    expect(early.body.message).toMatch(/^Vous pourrez déclarer le véhicule non remis à partir du /);
    const before = await http().get(base(id)).set('Cookie', renter.cookie).expect(200);
    expect(before.body.notProvided).toMatchObject({ allowed: false });

    // Midi du jour du départ, avancé de 11 jours pour le test.
    Object.assign(cancellations.inspectionSettings, { notProvidedAfterHour: -264 });
    Object.assign(inspections.settings, { notProvidedAfterHour: -264 });
    expect((await http().get(base(id)).set('Cookie', renter.cookie)).body.notProvided.allowed).toBe(
      true,
    );
    await http()
      .post(`/api/v1/bookings/mine/${id}/not-provided`)
      .set('Cookie', owner.cookie)
      .expect(404);
    const res = await declare(id).expect(200);
    expect(res.body).toMatchObject({
      status: 'CANCELLED',
      cancellation: {
        cancelledBy: 'OWNER',
        reason: 'VEHICLE_NOT_PROVIDED',
        renterRefundAmount: 257_500,
      },
    });
    expect(
      await prisma.transfer.findMany({ where: { bookingId: id, kind: 'REFUND' } }),
    ).toMatchObject([{ reason: 'CANCELLATION', amount: 257_500 }]);
    const [notice] = await prisma.notification.findMany({
      where: { userId: owner.user.id, type: 'VEHICLE_NOT_PROVIDED' },
    });
    expect(notice.body).toMatch(/^Rodrigue A\. déclare que la Toyota RAV4 ne lui a pas été remise/);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'booking.vehicle_not_provided', targetId: id },
      }),
    ).toBe(1);

    // Un état des lieux envoyé ferme la déclaration, même rouvert ensuite.
    const second = await paidBooking(app, provider, {
      renter,
      manager: owner,
      vehicleId,
      from: 20,
    });
    await clearRateLimits(app);
    await fill(second);
    await http()
      .post(`${base(second)}/submit`)
      .set('Cookie', owner.cookie)
      .expect(200);
    await http()
      .post(`${base(second)}/reopen`)
      .set('Cookie', owner.cookie)
      .expect(200);
    Object.assign(cancellations.inspectionSettings, { notProvidedAfterHour: -24 * 21 });
    const refused = await declare(second).expect(409);
    expect(refused.body.message).toMatch(/Le loueur a envoyé l’état des lieux de départ/);
  });
});
