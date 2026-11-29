import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cityId } from './support/cities.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const listing = (cityId: string) => ({
  category: 'SEDAN',
  make: 'Toyota',
  model: 'Corolla',
  year: 2018,
  transmission: 'MANUAL',
  fuel: 'PETROL',
  seats: 5,
  airConditioning: true,
  color: 'Blanc',
  registrationNumber: 'AB 4321 RB',
  cityId,
  district: 'Zogbo',
  dailyPrice: 20000,
  depositAmount: 0,
  driverOption: 'WITHOUT_DRIVER',
});

describe('Villes (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetState(app);
  });

  afterAll(async () => {
    await prisma.city.deleteMany({ where: { slug: 'ville-fermee' } });
    await app.close();
  });

  it('liste les villes du Bénin sans session, les plus demandées d’abord', async () => {
    const res = await http().get('/api/v1/cities').expect(200);
    expect(res.body.map((city: { name: string }) => city.name)).toEqual([
      'Cotonou',
      'Abomey-Calavi',
      'Porto-Novo',
      'Parakou',
      'Ouidah',
      'Bohicon',
      'Natitingou',
      'Lokossa',
      'Djougou',
      'Kandi',
    ]);
    expect(res.body[0]).toEqual({ id: expect.any(String), name: 'Cotonou', slug: 'cotonou' });
    await http().get('/api/v1/cities?country=SN').expect(200, []);
    await http().get('/api/v1/cities?country=benin').expect(400);
  });

  it('n’affiche pas une ville désactivée et ne l’accepte plus pour une annonce', async () => {
    const closed = await prisma.city.upsert({
      where: { countryCode_slug: { countryCode: 'BJ', slug: 'ville-fermee' } },
      update: { active: false },
      create: { countryCode: 'BJ', name: 'Ville fermée', slug: 'ville-fermee', active: false },
    });
    const res = await http().get('/api/v1/cities').expect(200);
    expect(res.body.some((city: { id: string }) => city.id === closed.id)).toBe(false);

    const owner = await createUser(app, { roles: ['RENTER', 'OWNER'] });
    const refused = await http()
      .post('/api/v1/vehicles')
      .set('Cookie', owner.cookie)
      .send(listing(closed.id))
      .expect(400);
    expect(refused.body.message).toBe('cityId: choisissez une ville de la liste');
  });

  it('rattache l’annonce à une ville de la liste et la renvoie avec son nom', async () => {
    const owner = await createUser(app, { roles: ['RENTER', 'OWNER'] });
    const created = await http()
      .post('/api/v1/vehicles')
      .set('Cookie', owner.cookie)
      .send(listing(await cityId(app, 'cotonou')))
      .expect(201);
    expect(created.body.city).toMatchObject({ name: 'Cotonou', slug: 'cotonou' });

    const moved = await http()
      .patch(`/api/v1/vehicles/${created.body.id}`)
      .set('Cookie', owner.cookie)
      .send({ cityId: await cityId(app, 'parakou') })
      .expect(200);
    expect(moved.body.city.name).toBe('Parakou');
    await http()
      .post('/api/v1/vehicles')
      .set('Cookie', owner.cookie)
      .send({ ...listing('pas-un-identifiant'), registrationNumber: 'AB 9876 RB' })
      .expect(400);
  });
});
