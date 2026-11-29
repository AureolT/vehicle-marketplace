import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { addDays, localToday, toDateOnly } from '../src/vehicles/rental-calendar.js';
import { cityId } from './support/cities.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

let cotonouId: string;
const inDays = (days: number) => toDateOnly(addDays(localToday(), days));

describe('Calendrier des véhicules (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Awaited<ReturnType<typeof createUser>>;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());

  const block = (body: object, cookie = owner.cookie) =>
    http().post(`/api/v1/vehicles/${vehicleId}/unavailabilities`).set('Cookie', cookie).send(body);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    cotonouId = await cityId(app);
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetState(app);
    owner = await createUser(app, { roles: ['RENTER', 'OWNER'] });
    vehicleId = (
      await prisma.vehicle.create({
        data: {
          ownerUserId: owner.user.id,
          createdById: owner.user.id,
          category: 'SEDAN',
          make: 'Toyota',
          model: 'Corolla',
          year: 2018,
          transmission: 'MANUAL',
          fuel: 'PETROL',
          seats: 5,
          airConditioning: true,
          color: 'Blanc',
          registrationNumber: 'AB 5678 RB',
          cityId: cotonouId,
          district: 'Cadjèhoun',
          dailyPrice: 20000,
          depositAmount: 0,
          driverOption: 'WITHOUT_DRIVER',
        },
      })
    ).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('crée une annonce avec 1 à 30 jours de location et 1 jour de préavis par défaut', async () => {
    const vehicle = await http()
      .get(`/api/v1/vehicles/${vehicleId}`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(vehicle.body).toMatchObject({ minRentalDays: 1, maxRentalDays: 30, noticeDays: 1 });
  });

  it('modifie les durées et le préavis, en refusant un minimum supérieur au maximum', async () => {
    const res = await http()
      .patch(`/api/v1/vehicles/${vehicleId}`)
      .set('Cookie', owner.cookie)
      .send({ minRentalDays: 3, maxRentalDays: 14, noticeDays: 2 })
      .expect(200);
    expect(res.body).toMatchObject({ minRentalDays: 3, maxRentalDays: 14, noticeDays: 2 });

    const refused = await http()
      .patch(`/api/v1/vehicles/${vehicleId}`)
      .set('Cookie', owner.cookie)
      .send({ minRentalDays: 20 })
      .expect(400);
    expect(refused.body.message).toBe(
      'maxRentalDays: la durée maximale doit être au moins égale à la durée minimale',
    );
  });

  it('bloque des périodes sans chevauchement, puis les débloque', async () => {
    const first = await block({ startsOn: inDays(5), endsOn: inDays(8), note: 'Révision' }).expect(
      201,
    );
    expect(first.body).toMatchObject({ startsOn: inDays(5), endsOn: inDays(8), note: 'Révision' });
    await block({ startsOn: inDays(9), endsOn: inDays(9) }).expect(201);

    const overlap = await block({ startsOn: inDays(8), endsOn: inDays(12) }).expect(409);
    expect(overlap.body.message).toBe('Cette période chevauche une indisponibilité déjà prévue.');

    const list = await http()
      .get(`/api/v1/vehicles/${vehicleId}/unavailabilities`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(list.body.map((p: { startsOn: string }) => p.startsOn)).toEqual([inDays(5), inDays(9)]);

    await http()
      .delete(`/api/v1/vehicles/${vehicleId}/unavailabilities/${first.body.id}`)
      .set('Cookie', owner.cookie)
      .expect(204);
    await block({ startsOn: inDays(6), endsOn: inDays(7) }).expect(201);
  });

  it('refuse une période dans le passé, à l’envers ou trop longue', async () => {
    expect(
      (await block({ startsOn: inDays(-1), endsOn: inDays(2) }).expect(400)).body.message,
    ).toBe('startsOn: la période ne peut pas commencer dans le passé');
    expect((await block({ startsOn: inDays(5), endsOn: inDays(4) }).expect(400)).body.message).toBe(
      'endsOn: la fin précède le début',
    );
    await block({ startsOn: inDays(1), endsOn: inDays(400) }).expect(400);
    await block({ startsOn: '24/12/2026', endsOn: inDays(4) }).expect(400);
  });

  it('protège le chevauchement en base, même sans passer par l’API', async () => {
    await block({ startsOn: inDays(5), endsOn: inDays(8) }).expect(201);
    await expect(
      prisma.vehicleUnavailability.create({
        data: {
          vehicleId,
          startsOn: new Date(`${inDays(8)}T00:00:00.000Z`),
          endsOn: new Date(`${inDays(10)}T00:00:00.000Z`),
        },
      }),
    ).rejects.toThrow(/vehicle_unavailabilities_no_overlap/);
  });

  it('réserve le calendrier aux gestionnaires de l’annonce', async () => {
    const stranger = await createUser(app);
    await block({ startsOn: inDays(5), endsOn: inDays(8) }, stranger.cookie).expect(404);
    await http()
      .get(`/api/v1/vehicles/${vehicleId}/unavailabilities`)
      .set('Cookie', stranger.cookie)
      .expect(404);
    await http().get(`/api/v1/vehicles/${vehicleId}/unavailabilities`).expect(401);
  });

  it('montre au public les dates bloquées d’une annonce publiée, sans leur note', async () => {
    await block({ startsOn: inDays(5), endsOn: inDays(8), note: 'Mariage du cousin' }).expect(201);
    await http().get(`/api/v1/vehicles/${vehicleId}/availability`).expect(404);

    await prisma.vehicle.update({
      where: { id: vehicleId },
      data: { status: 'PUBLISHED', publishedAt: new Date(), noticeDays: 2 },
    });
    const res = await http().get(`/api/v1/vehicles/${vehicleId}/availability`).expect(200);
    expect(res.body).toEqual({
      from: inDays(0),
      to: inDays(90),
      earliestStart: inDays(2),
      minRentalDays: 1,
      maxRentalDays: 30,
      noticeDays: 2,
      unavailable: [{ startsOn: inDays(5), endsOn: inDays(8) }],
    });
    expect(JSON.stringify(res.body)).not.toContain('cousin');
    await http()
      .get(`/api/v1/vehicles/${vehicleId}/availability?from=${inDays(0)}&to=${inDays(300)}`)
      .expect(400);
  });
});
