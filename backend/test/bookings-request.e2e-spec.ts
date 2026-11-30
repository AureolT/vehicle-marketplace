import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import type { Prisma, VerificationKind } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { addDays, localToday, toDateOnly } from '../src/vehicles/rental-calendar.js';
import { cityId } from './support/cities.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const inDays = (days: number) => toDateOnly(addDays(localToday(), days));
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
let plateCounter = 0;
const randomPhone = () => `+22901${String(randomBytes(4).readUInt32BE() % 1e8).padStart(8, '0')}`;

describe('Demande de réservation (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let cotonouId: string;
  let owner: Awaited<ReturnType<typeof createUser>>;
  let renter: Awaited<ReturnType<typeof createUser>>;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());

  const verify = async (userId: string, kind: VerificationKind) => {
    const file = await prisma.storedFile.create({
      data: {
        ownerId: userId,
        purpose: kind === 'IDENTITY' ? 'IDENTITY_DOCUMENT' : 'DRIVER_LICENSE',
        contentType: 'image/jpeg',
        size: 10,
        sha256: randomBytes(32).toString('hex'),
        storageKey: `private/${userId}/${randomUUID()}`,
      },
    });
    await prisma.verificationRequest.create({
      data: {
        kind,
        applicantId: userId,
        documentType: kind === 'IDENTITY' ? 'PASSPORT' : 'INTERNATIONAL_DRIVER_LICENSE',
        status: 'APPROVED',
        reviewedAt: new Date(),
        documents: { create: [{ role: 'FRONT', fileId: file.id }] },
      },
    });
  };

  const verifiedRenter = async ({
    identity = true,
    license = true,
  }: { identity?: boolean; license?: boolean } = {}) => {
    const user = await createUser(app, {
      phone: randomPhone(),
      firstName: 'Rodrigue',
      lastName: 'Agossou',
    });
    if (identity) await verify(user.user.id, 'IDENTITY');
    if (license) await verify(user.user.id, 'DRIVER_LICENSE');
    return user;
  };

  const publishedVehicle = async (data: Partial<Prisma.VehicleUncheckedCreateInput> = {}) =>
    (
      await prisma.vehicle.create({
        data: {
          ownerUserId: owner.user.id,
          createdById: owner.user.id,
          status: 'PUBLISHED',
          publishedAt: new Date(),
          category: 'SUV',
          make: 'Toyota',
          model: 'RAV4',
          year: 2020,
          transmission: 'AUTOMATIC',
          fuel: 'PETROL',
          seats: 5,
          airConditioning: true,
          color: 'Gris',
          registrationNumber: `RB ${String(++plateCounter).padStart(4, '0')} BJ`,
          cityId: cotonouId,
          district: 'Cadjèhoun',
          dailyPrice: 25_000,
          weeklyDiscountPercent: 10,
          depositAmount: 100_000,
          driverOption: 'BOTH',
          driverDailyPrice: 10_000,
          ...data,
        },
      })
    ).id;

  // 7 jours à 25 000 FCFA avec 10 % à la semaine : 157 500 FCFA ; avec chauffeur : + 70 000.
  const body = (overrides: Record<string, unknown> = {}) => ({
    vehicleId,
    startsOn: inDays(10),
    endsOn: inDays(16),
    withDriver: false,
    expectedTotalAmount: 157_500,
    ...overrides,
  });

  const send = (payload: object, cookie = renter.cookie) =>
    http().post('/api/v1/bookings').set('Cookie', cookie).send(payload);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
    cotonouId = await cityId(app);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetState(app);
    owner = await createUser(app, { roles: ['RENTER', 'OWNER'], firstName: 'Koffi' });
    renter = await verifiedRenter();
    vehicleId = await publishedVehicle();
  });

  it('enregistre une demande valide au prix figé et prévient le propriétaire', async () => {
    const before = Date.now();
    const res = await send(body({ message: '  Mariage à Ouidah le 13.  ' })).expect(201);

    expect(res.body).toMatchObject({
      status: 'PENDING',
      startsOn: inDays(10),
      endsOn: inDays(16),
      days: 7,
      withDriver: false,
      message: 'Mariage à Ouidah le 13.',
      publisher: { kind: 'OWNER', displayName: 'Koffi H.' },
      vehicle: { id: vehicleId, make: 'Toyota', model: 'RAV4', city: 'Cotonou' },
      price: {
        currency: 'XOF',
        dailyPrice: 25_000,
        baseAmount: 175_000,
        discountPercent: 10,
        discountAmount: 17_500,
        driverDailyPrice: null,
        driverAmount: 0,
        totalAmount: 157_500,
        depositAmount: 100_000,
      },
      payBy: null,
      declineReason: null,
    });
    expect(res.body.reference).toMatch(/^DH-[0-9A-HJKMNP-TV-Z]{8}$/);
    const respondBy = new Date(res.body.respondBy).getTime();
    expect(respondBy - before).toBeGreaterThanOrEqual(24 * 3600 * 1000 - 1000);
    expect(respondBy - Date.now()).toBeLessThanOrEqual(24 * 3600 * 1000);
    expect(res.body).not.toHaveProperty('commissionRateBps');

    const stored = await prisma.booking.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(stored).toMatchObject({
      commissionRateBps: 1000,
      ownerUserId: owner.user.id,
      agencyId: null,
    });
    expect(
      await prisma.bookingEvent.count({ where: { bookingId: stored.id, toStatus: 'PENDING' } }),
    ).toBe(1);

    const [notification] = await prisma.notification.findMany({
      where: { userId: owner.user.id, type: 'BOOKING_REQUESTED' },
    });
    expect(notification).toMatchObject({
      title: 'Nouvelle demande de réservation',
      link: `/compte/demandes/${stored.id}`,
    });
    expect(notification!.body).toContain('Rodrigue A. souhaite louer votre Toyota RAV4');
    expect(
      await prisma.auditEvent.count({
        where: { action: 'booking.requested', targetId: stored.id },
      }),
    ).toBe(1);
  });

  it('fige le prix de la fiche publique et ignore tout montant envoyé par le navigateur', async () => {
    const listing = await http()
      .get(
        `/api/v1/listings/${vehicleId}?startsOn=${inDays(10)}&endsOn=${inDays(16)}&withDriver=true`,
      )
      .expect(200);
    expect(listing.body).toMatchObject({ available: true, quote: { totalAmount: 227_500 } });

    const res = await send(
      body({ withDriver: true, expectedTotalAmount: 227_500, totalAmount: 1, depositAmount: 0 }),
    ).expect(201);
    expect(res.body.price).toMatchObject({
      totalAmount: 227_500,
      depositAmount: 100_000,
      driverAmount: 70_000,
    });

    await prisma.vehicle.update({ where: { id: vehicleId }, data: { dailyPrice: 40_000 } });
    const after = await http()
      .get(`/api/v1/bookings/mine/${res.body.id}`)
      .set('Cookie', renter.cookie)
      .expect(200);
    expect(after.body.price.totalAmount).toBe(227_500);
  });

  it('refuse la demande si le prix a changé depuis l’affichage', async () => {
    const res = await send(body({ expectedTotalAmount: 150_000 })).expect(409);
    expect(res.body.code).toBe('BOOKING_PRICE_CHANGED');
    expect(await prisma.booking.count()).toBe(0);
  });

  it('liste ce qui manque au locataire avant d’envoyer une demande', async () => {
    const newcomer = await createUser(app);
    const res = await send(body(), newcomer.cookie).expect(403);
    expect(res.body).toMatchObject({
      code: 'BOOKING_REQUIREMENTS_MISSING',
      message: [
        'Vérifiez votre numéro de téléphone.',
        'Faites vérifier votre pièce d’identité.',
        'Faites vérifier votre permis de conduire.',
      ],
    });
    const eligibility = await http()
      .get('/api/v1/bookings/eligibility')
      .set('Cookie', newcomer.cookie)
      .expect(200);
    expect(eligibility.body).toEqual({
      eligible: false,
      phoneVerified: false,
      identity: 'NONE',
      driverLicense: 'NONE',
      missing: ['PHONE', 'IDENTITY', 'DRIVER_LICENSE'],
    });

    const noLicense = await verifiedRenter({ license: false });
    expect((await send(body(), noLicense.cookie).expect(403)).body.message).toEqual([
      'Faites vérifier votre permis de conduire.',
    ]);
    await send(body({ withDriver: true, expectedTotalAmount: 227_500 }), noLicense.cookie).expect(
      201,
    );
    const withDriver = await http()
      .get('/api/v1/bookings/eligibility?withDriver=true')
      .set('Cookie', noLicense.cookie)
      .expect(200);
    expect(withDriver.body).toMatchObject({ eligible: true, driverLicense: null, missing: [] });
  });

  it('refuse des dates contraires au préavis ou aux durées de l’annonce', async () => {
    await prisma.vehicle.update({
      where: { id: vehicleId },
      data: { noticeDays: 3, minRentalDays: 2, maxRentalDays: 10 },
    });
    expect(
      (
        await send(
          body({ startsOn: inDays(2), endsOn: inDays(4), expectedTotalAmount: 75_000 }),
        ).expect(422)
      ).body.message,
    ).toMatch(/^startsOn: la location doit commencer au plus tôt le/);
    await send(
      body({ startsOn: inDays(10), endsOn: inDays(10), expectedTotalAmount: 25_000 }),
    ).expect(422);
    await send(body({ startsOn: inDays(10), endsOn: inDays(25), expectedTotalAmount: 0 })).expect(
      422,
    );
    await send(body({ startsOn: inDays(16), endsOn: inDays(10) })).expect(422);
  });

  it('refuse une option chauffeur que l’annonce ne propose pas', async () => {
    const withoutDriver = await publishedVehicle({
      driverOption: 'WITHOUT_DRIVER',
      driverDailyPrice: null,
    });
    const res = await send(
      body({ vehicleId: withoutDriver, withDriver: true, expectedTotalAmount: 227_500 }),
    ).expect(422);
    expect(res.body.message).toBe('withDriver: ce véhicule se loue sans chauffeur');
  });

  it('refuse des dates bloquées par le propriétaire ou par une réservation acceptée', async () => {
    await prisma.vehicleUnavailability.create({
      data: { vehicleId, startsOn: day(inDays(14)), endsOn: day(inDays(20)) },
    });
    const listing = await http()
      .get(`/api/v1/listings/${vehicleId}?startsOn=${inDays(10)}&endsOn=${inDays(16)}`)
      .expect(200);
    expect(listing.body.available).toBe(false);
    expect((await send(body()).expect(409)).body.code).toBe('BOOKING_DATES_UNAVAILABLE');

    await prisma.vehicleUnavailability.deleteMany();
    const other = await verifiedRenter();
    const accepted = await send(body(), other.cookie).expect(201);
    await prisma.$transaction([
      prisma.booking.update({
        where: { id: accepted.body.id },
        data: {
          status: 'ACCEPTED',
          respondedAt: new Date(),
          payBy: new Date(Date.now() + 3600_000),
        },
      }),
      prisma.vehicleUnavailability.create({
        data: {
          vehicleId,
          startsOn: day(inDays(10)),
          endsOn: day(inDays(16)),
          bookingId: accepted.body.id,
        },
      }),
    ]);
    expect(
      (await send(body({ startsOn: inDays(16), endsOn: inDays(22) })).expect(409)).body.code,
    ).toBe('BOOKING_DATES_UNAVAILABLE');
  });

  it('accepte deux locataires sur les mêmes dates, mais pas deux demandes du même locataire', async () => {
    const other = await verifiedRenter();
    await send(body()).expect(201);
    await send(body(), other.cookie).expect(201);
    const again = await send(body({ startsOn: inDays(12), endsOn: inDays(18) })).expect(409);
    expect(again.body.code).toBe('BOOKING_ALREADY_REQUESTED');
  });

  it('empêche le propriétaire et les membres de l’agence de réserver leur véhicule', async () => {
    await verify(owner.user.id, 'IDENTITY');
    await verify(owner.user.id, 'DRIVER_LICENSE');
    await prisma.user.update({
      where: { id: owner.user.id },
      data: { phone: randomPhone(), phoneVerifiedAt: new Date() },
    });
    await send(body(), owner.cookie).expect(403);

    const manager = await verifiedRenter();
    const agency = await prisma.agency.create({
      data: {
        name: 'Cotonou Auto Location',
        phone: '+2290196000001',
        city: 'Cotonou',
        status: 'VERIFIED',
        createdById: owner.user.id,
        members: {
          create: [
            { userId: owner.user.id, role: 'OWNER' },
            { userId: manager.user.id, role: 'MANAGER' },
          ],
        },
      },
    });
    const agencyVehicle = await publishedVehicle({ ownerUserId: null, agencyId: agency.id });
    await send(body({ vehicleId: agencyVehicle }), manager.cookie).expect(403);

    const res = await send(body({ vehicleId: agencyVehicle })).expect(201);
    expect(res.body.publisher).toMatchObject({
      kind: 'AGENCY',
      displayName: 'Cotonou Auto Location',
    });
    const notified = await prisma.notification.findMany({
      where: { type: 'BOOKING_REQUESTED' },
      select: { userId: true },
    });
    expect(notified.map(({ userId }) => userId).sort()).toEqual(
      [owner.user.id, manager.user.id].sort(),
    );
  });

  it('refuse une annonce non publiée ou inexistante', async () => {
    const draft = await publishedVehicle({ status: 'DRAFT', publishedAt: null });
    await send(body({ vehicleId: draft })).expect(404);
    await send(body({ vehicleId: randomUUID() })).expect(404);
  });

  it('limite à 5 demandes en attente par locataire', async () => {
    for (let i = 0; i < 5; i++) {
      const id = await publishedVehicle();
      await send(body({ vehicleId: id })).expect(201);
    }
    const sixth = await publishedVehicle();
    await send(body({ vehicleId: sixth })).expect(429);
  });

  it('montre ses réservations au locataire seulement', async () => {
    const first = await send(body()).expect(201);
    const second = await send(
      body({ vehicleId: await publishedVehicle(), startsOn: inDays(20), endsOn: inDays(26) }),
    ).expect(201);

    const page = await http()
      .get('/api/v1/bookings/mine?limit=1')
      .set('Cookie', renter.cookie)
      .expect(200);
    expect(page.body.data.map((b: { id: string }) => b.id)).toEqual([second.body.id]);
    const next = await http()
      .get(`/api/v1/bookings/mine?limit=1&cursor=${page.body.nextCursor}`)
      .set('Cookie', renter.cookie)
      .expect(200);
    expect(next.body).toMatchObject({ data: [{ id: first.body.id }], nextCursor: null });

    const stranger = await createUser(app);
    await http()
      .get(`/api/v1/bookings/mine/${first.body.id}`)
      .set('Cookie', stranger.cookie)
      .expect(404);
    await http()
      .get(`/api/v1/bookings/mine/${first.body.id}`)
      .set('Cookie', owner.cookie)
      .expect(404);
    await http().get('/api/v1/bookings/mine').expect(401);
    await http().post('/api/v1/bookings').send(body()).expect(401);
  });

  it('valide le corps de la demande', async () => {
    await send(body({ startsOn: '12/12/2026' })).expect(400);
    await send(body({ vehicleId: 'abc' })).expect(400);
    await send(body({ message: 'x'.repeat(501) })).expect(400);
    await send(body({ expectedTotalAmount: 157_500.5 })).expect(400);
  });
});
