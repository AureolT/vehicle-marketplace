import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import type { Prisma, User } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { addDays, localToday, toDateOnly } from '../src/vehicles/rental-calendar.js';
import { cityId } from './support/cities.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const inDays = (days: number) => toDateOnly(addDays(localToday(), days));
const asDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('Recherche publique (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: User;
  let cotonou: string;
  let parakou: string;
  let plates = 0;
  const http = () => request(app.getHttpServer());

  const published = async (data: Partial<Prisma.VehicleUncheckedCreateInput> = {}) => {
    const vehicle = await prisma.vehicle.create({
      data: {
        ownerUserId: data.agencyId ? null : owner.id,
        createdById: owner.id,
        status: 'PUBLISHED',
        publishedAt: new Date(Date.now() + plates * 1000),
        category: 'SEDAN',
        make: 'Toyota',
        model: 'Corolla',
        year: 2018,
        transmission: 'MANUAL',
        fuel: 'PETROL',
        seats: 5,
        airConditioning: true,
        color: 'Blanc',
        registrationNumber: `AB ${1000 + plates++} RB`,
        cityId: cotonou,
        district: 'Akpakpa',
        dailyPrice: 25000,
        depositAmount: 100000,
        driverOption: 'WITHOUT_DRIVER',
        ...data,
      },
    });
    await prisma.vehiclePhoto.create({
      data: {
        vehicleId: vehicle.id,
        view: 'FRONT',
        position: 0,
        contentType: 'image/jpeg',
        size: 10,
        storageKey: `vehicles/${vehicle.id}/${randomUUID()}`,
      },
    });
    return vehicle.id;
  };

  const search = (query: string) => http().get(`/api/v1/listings?${query}`);
  const ids = (body: { data: { id: string }[] }) => body.data.map((item) => item.id);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
    cotonou = await cityId(app, 'cotonou');
    parakou = await cityId(app, 'parakou');
  });

  beforeEach(async () => {
    await resetState(app);
    owner = (
      await createUser(app, { roles: ['RENTER', 'OWNER'], firstName: 'Koffi', lastName: 'zinsou' })
    ).user;
  });

  afterAll(async () => {
    await app.close();
  });

  it('liste les annonces publiées de la ville, moins chères d’abord, sans jamais la plaque', async () => {
    const cheap = await published({ dailyPrice: 18000 });
    const expensive = await published({ dailyPrice: 45000 });
    await published({ cityId: parakou });
    await published({ status: 'DRAFT', publishedAt: null });

    const res = await search('city=cotonou').expect(200);
    expect(ids(res.body)).toEqual([cheap, expensive]);
    expect(res.body).toMatchObject({ page: 1, pageSize: 20, total: 2 });
    expect(res.body.data[0]).toMatchObject({
      city: { name: 'Cotonou', slug: 'cotonou' },
      publisher: { kind: 'OWNER', displayName: 'Koffi Z.', badge: 'Identité vérifiée' },
      quote: null,
    });
    expect(res.body.data[0].coverPhoto.thumbnailUrl).toMatch(/\?taille=miniature$/);
    expect(JSON.stringify(res.body)).not.toMatch(/AB \d{4} RB|ownerUserId|registrationNumber/);

    const recent = await search('city=cotonou&sort=recent').expect(200);
    expect(ids(recent.body)).toEqual([expensive, cheap]);
    await search('city=dakar').expect(200, { data: [], page: 1, pageSize: 20, total: 0 });
  });

  it('masque les annonces d’un compte suspendu ou d’une agence non vérifiée', async () => {
    const visible = await published();
    const suspended = (await createUser(app, { roles: ['RENTER', 'OWNER'] })).user;
    await published({ ownerUserId: suspended.id });
    await prisma.user.update({ where: { id: suspended.id }, data: { status: 'SUSPENDED' } });
    const agency = await prisma.agency.create({
      data: {
        name: 'Bill car',
        phone: '+2290196000001',
        city: 'Cotonou',
        status: 'VERIFIED',
        createdById: owner.id,
      },
    });
    const agencyVehicle = await published({ agencyId: agency.id });
    const closed = await prisma.agency.create({
      data: {
        name: 'Fermée',
        phone: '+2290196000002',
        city: 'Cotonou',
        status: 'SUSPENDED',
        createdById: owner.id,
      },
    });
    await published({ agencyId: closed.id });

    const res = await search('city=cotonou').expect(200);
    expect(ids(res.body).sort()).toEqual([visible, agencyVehicle].sort());
    expect(
      res.body.data.find((item: { id: string }) => item.id === agencyVehicle).publisher,
    ).toEqual({
      kind: 'AGENCY',
      displayName: 'Bill car',
      badge: 'Agence vérifiée',
      profileId: agency.id,
    });
  });

  it('filtre par catégorie, boîte, places, chauffeur et budget', async () => {
    const suv = await published({
      category: 'SUV',
      transmission: 'AUTOMATIC',
      seats: 7,
      dailyPrice: 40000,
    });
    const pickup = await published({
      category: 'PICKUP',
      driverOption: 'WITH_DRIVER',
      driverDailyPrice: 10000,
    });
    const both = await published({ driverOption: 'BOTH', driverDailyPrice: 8000 });
    const sedan = await published();

    expect(ids((await search('city=cotonou&category=SUV,PICKUP').expect(200)).body).sort()).toEqual(
      [suv, pickup].sort(),
    );
    expect(ids((await search('city=cotonou&transmission=AUTOMATIC').expect(200)).body)).toEqual([
      suv,
    ]);
    expect(ids((await search('city=cotonou&minSeats=6').expect(200)).body)).toEqual([suv]);
    expect(ids((await search('city=cotonou&maxDailyPrice=30000').expect(200)).body)).not.toContain(
      suv,
    );
    expect(ids((await search('city=cotonou&driver=with').expect(200)).body).sort()).toEqual(
      [pickup, both].sort(),
    );
    expect(ids((await search('city=cotonou&driver=without').expect(200)).body).sort()).toEqual(
      [suv, both, sedan].sort(),
    );
    await search('city=cotonou&category=BATEAU').expect(400);
  });

  it('ne garde que les véhicules libres et ouverts à ces dates, avec le prix total', async () => {
    const free = await published({ weeklyDiscountPercent: 10 });
    const blocked = await published();
    await prisma.vehicleUnavailability.create({
      data: { vehicleId: blocked, startsOn: asDate(inDays(12)), endsOn: asDate(inDays(14)) },
    });
    await published({ noticeDays: 30 });
    await published({ minRentalDays: 10 });
    await published({ maxRentalDays: 3 });

    const res = await search(`city=cotonou&startsOn=${inDays(10)}&endsOn=${inDays(16)}`).expect(
      200,
    );
    expect(ids(res.body)).toEqual([free]);
    expect(res.body.data[0].quote).toEqual({
      days: 7,
      rentalAmount: 175000,
      discountPercent: 10,
      discountAmount: 17500,
      driverAmount: 0,
      totalAmount: 157500,
      depositAmount: 100000,
      withDriver: false,
    });

    const after = await search(`city=cotonou&startsOn=${inDays(15)}&endsOn=${inDays(16)}`).expect(
      200,
    );
    expect(ids(after.body)).toContain(blocked);
  });

  it('vérifie les dates demandées', async () => {
    expect((await search(`city=cotonou&startsOn=${inDays(3)}`).expect(400)).body.message).toBe(
      'startsOn: indiquez les deux dates, ou aucune',
    );
    await search(`city=cotonou&startsOn=${inDays(-2)}&endsOn=${inDays(2)}`).expect(400);
    await search(`city=cotonou&startsOn=${inDays(5)}&endsOn=${inDays(2)}`).expect(400);
    await search(`city=cotonou&startsOn=${inDays(1)}&endsOn=${inDays(120)}`).expect(400);
    await search('startsOn=2026-12-01').expect(400);
  });

  it('pagine par 20 résultats', async () => {
    for (let i = 0; i < 21; i++) await published({ dailyPrice: 20000 + i * 100 });
    const second = await search('city=cotonou&page=2').expect(200);
    expect(second.body).toMatchObject({ page: 2, total: 21 });
    expect(second.body.data).toHaveLength(1);
    expect(second.body.data[0].dailyPrice).toBe(22000);
  });

  it('présente la fiche publique d’une annonce, avec ses photos et le prix des dates', async () => {
    const id = await published({
      driverOption: 'BOTH',
      driverDailyPrice: 10000,
      description: 'Climatisée, idéale pour Ouidah.',
      dailyMileageLimitKm: 200,
    });
    const res = await http().get(`/api/v1/listings/${id}`).expect(200);
    expect(res.body).toMatchObject({
      id,
      description: 'Climatisée, idéale pour Ouidah.',
      dailyMileageLimitKm: 200,
      depositAmount: 100000,
      minRentalDays: 1,
      maxRentalDays: 30,
      noticeDays: 1,
      quote: null,
    });
    expect(res.body.photos).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toMatch(
      /AB \d{4} RB|ownerUserId|registrationNumber|agencyId/,
    );

    const withDriver = await http()
      .get(`/api/v1/listings/${id}?startsOn=${inDays(3)}&endsOn=${inDays(4)}&withDriver=true`)
      .expect(200);
    expect(withDriver.body.quote).toMatchObject({
      days: 2,
      driverAmount: 20000,
      totalAmount: 70000,
      withDriver: true,
    });

    const tooSoon = await http()
      .get(`/api/v1/listings/${id}?startsOn=${inDays(0)}&endsOn=${inDays(2)}`)
      .expect(400);
    expect(tooSoon.body.message).toMatch(/^startsOn: la location doit commencer au plus tôt le /);
  });

  it('ne montre pas la fiche d’une annonce qui n’est pas publiée', async () => {
    const draft = await published({ status: 'DRAFT', publishedAt: null });
    await http().get(`/api/v1/listings/${draft}`).expect(404);
    await http().get('/api/v1/listings/pas-un-identifiant').expect(400);
  });
});
