import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { contractFingerprint } from '../src/contracts/contract-content.js';
import { PaymentJobs } from '../src/payments/payment-jobs.js';
import { PaymentProvider } from '../src/payments/payment-provider.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { inDays, publishedVehicle, randomPhone, verifiedRenter } from './support/bookings.js';
import { FakePaymentProvider } from './support/fake-payment.provider.js';
import { resetState } from './support/reset.js';
import { agencyTeam, paidBooking } from './support/rentals.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

const binary = (res: request.Response, done: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

describe('Contrat de location (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Actor;
  let renter: Actor;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());
  const provider = new FakePaymentProvider();
  const contract = (id: string, cookie: string) =>
    http().get(`/api/v1/bookings/${id}/contract`).set('Cookie', cookie);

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
    vehicleId = await publishedVehicle(app, {
      ownerUserId: owner.user.id,
      dailyMileageLimitKm: 200,
    });
    provider.clear();
    vi.restoreAllMocks();
    vi.spyOn(app.get(PaymentJobs), 'add').mockResolvedValue();
  });

  it('montre un projet avant le paiement, puis fige le contrat au paiement', async () => {
    const created = await http()
      .post('/api/v1/bookings')
      .set('Cookie', renter.cookie)
      .send({ vehicleId, startsOn: inDays(10), endsOn: inDays(16), expectedTotalAmount: 157_500 })
      .expect(201);
    const pending = await contract(created.body.id, owner.cookie).expect(200);
    expect(pending.body).toMatchObject({
      status: 'DRAFT',
      sha256: null,
      frozenAt: null,
      acceptances: { owner: { at: null }, renter: { at: null } },
    });

    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId, from: 20 });
    const res = await contract(id, renter.cookie).expect(200);
    expect(res.body).toMatchObject({
      status: 'ACCEPTED',
      bookingId: id,
      templateVersion: 1,
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      frozenAt: expect.any(String),
      cancelledAt: null,
      owner: { kind: 'OWNER', firstName: 'Koffi', lastName: 'Mensah', identityVerified: false },
      renter: {
        firstName: 'Rodrigue',
        lastName: 'Agossou',
        identityVerified: true,
        driverLicenseVerified: true,
      },
      vehicle: {
        make: 'Toyota',
        model: 'RAV4',
        registrationNumber: expect.stringMatching(/^RB \d{4} BJ$/),
        city: 'Cotonou',
        district: 'Cadjèhoun',
      },
      period: {
        startsOn: inDays(20),
        endsOn: inDays(26),
        days: 7,
        withDriver: false,
        dailyMileageLimitKm: 200,
        includedKm: 1400,
      },
      price: { totalAmount: 157_500, depositAmount: 100_000, commissionAmount: 15_750 },
      acceptances: {
        owner: { at: expect.any(String), by: null },
        renter: { at: expect.any(String) },
      },
    });
    expect(res.body.clauses.map(({ id: clause }: { id: string }) => clause)).toEqual([
      'usage',
      'mileage-fuel',
      'inspections',
      'deposit',
      'cancellation',
      'incidents',
      'platform',
    ]);
    expect(res.body.clauses[3].text).toMatch(/Caution de 100\s000 FCFA/);

    const stored = await prisma.contract.findUniqueOrThrow({ where: { bookingId: id } });
    expect(stored.sha256).toBe(res.body.sha256);
    expect(contractFingerprint(stored.content)).toBe(stored.sha256);
    expect(
      await prisma.auditEvent.count({ where: { action: 'contract.created', targetId: id } }),
    ).toBe(1);
    const [paid] = await prisma.notification.findMany({
      where: { userId: renter.user.id, type: 'BOOKING_PAID' },
    });
    expect(paid.body).toMatch(/Le contrat de location est sur la réservation/);
  });

  it('ne change pas quand l’annonce ou les comptes changent', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    const before = await contract(id, owner.cookie).expect(200);
    await prisma.vehicle.update({
      where: { id: vehicleId },
      data: { color: 'Rouge', dailyMileageLimitKm: 100, depositAmount: 300_000 },
    });
    await prisma.user.update({ where: { id: renter.user.id }, data: { lastName: 'Autre' } });
    const after = await contract(id, owner.cookie).expect(200);
    expect(after.body).toEqual(before.body);
  });

  it('produit le PDF du contrat figé, pour les parties seulement', async () => {
    const outsider = await createUser(app, { roles: ['RENTER', 'OWNER'] });
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    const pdf = await http()
      .get(`/api/v1/bookings/${id}/contract/pdf`)
      .set('Cookie', renter.cookie)
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toMatch(/^attachment; filename="contrat-DH-/);
    expect(pdf.headers['cache-control']).toBe('private, no-store');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    expect(
      await prisma.auditEvent.count({ where: { action: 'contract.downloaded', targetId: id } }),
    ).toBe(1);

    await contract(id, outsider.cookie).expect(404);
    await http()
      .get(`/api/v1/bookings/${id}/contract/pdf`)
      .set('Cookie', outsider.cookie)
      .expect(404);
    await http().get(`/api/v1/bookings/${id}/contract`).expect(401);
  });

  it('montre le contrat à l’agence, et au chauffeur sans aucun montant', async () => {
    const { agency, manager, driver } = await agencyTeam(app, owner);
    const agencyVehicle = await publishedVehicle(app, { ownerUserId: null, agencyId: agency.id });
    const id = await paidBooking(app, provider, {
      renter,
      manager,
      vehicleId: agencyVehicle,
      withDriver: true,
      expectedTotalAmount: 227_500,
    });
    await prisma.booking.update({ where: { id }, data: { driverId: driver.user.id } });

    const managed = await contract(id, manager.cookie).expect(200);
    expect(managed.body).toMatchObject({
      owner: {
        kind: 'AGENCY',
        name: 'Cotonou Auto Location',
        city: 'Cotonou',
        verified: true,
        representedBy: 'Koffi Mensah',
      },
      acceptances: { owner: { by: 'Awa Kossou' } },
      price: { totalAmount: 227_500 },
    });
    expect(managed.body.clauses[0].text).toMatch(/conduit par un chauffeur de l’agence/);

    const forDriver = await contract(id, driver.cookie).expect(200);
    expect(forDriver.body.price).toBeNull();
    expect(forDriver.body.clauses.map(({ id: clause }: { id: string }) => clause)).toEqual([
      'usage',
      'mileage-fuel',
      'inspections',
      'incidents',
    ]);
    expect(JSON.stringify(forDriver.body)).not.toMatch(/FCFA/);
  });

  it('produit un contrat manquant à la première consultation, et refuse un contenu modifié', async () => {
    const id = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
    const first = await contract(id, renter.cookie).expect(200);
    await prisma.contract.delete({ where: { bookingId: id } });
    const again = await contract(id, renter.cookie).expect(200);
    expect(again.body.sha256).toBe(first.body.sha256);

    const stored = await prisma.contract.findUniqueOrThrow({ where: { bookingId: id } });
    await prisma.contract.update({
      where: { id: stored.id },
      data: { content: { ...(stored.content as object), reference: 'DH-AAAAAAAA' } },
    });
    await contract(id, renter.cookie).expect(500);
  });

  it('n’a pas de contrat pour une demande refusée', async () => {
    const created = await http()
      .post('/api/v1/bookings')
      .set('Cookie', renter.cookie)
      .send({ vehicleId, startsOn: inDays(10), endsOn: inDays(16), expectedTotalAmount: 157_500 })
      .expect(201);
    await http()
      .post(`/api/v1/bookings/received/${created.body.id}/decline`)
      .set('Cookie', owner.cookie)
      .send({ reason: 'OTHER' })
      .expect(200);
    const res = await contract(created.body.id, renter.cookie).expect(409);
    expect(res.body.code).toBe('CONTRACT_UNAVAILABLE');
  });
});
