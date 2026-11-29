import { randomBytes, randomUUID } from 'node:crypto';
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

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1024, 1)]);

const listing = (overrides: Record<string, unknown> = {}) => ({
  category: 'SUV',
  make: 'Toyota',
  model: 'RAV4',
  year: 2019,
  transmission: 'AUTOMATIC',
  fuel: 'PETROL',
  seats: 5,
  airConditioning: true,
  color: 'Gris',
  description: 'Entretenu chez le concessionnaire.',
  registrationNumber: ' ab 1234 rb ',
  cityId: cotonouId,
  district: 'Fidjrossè',
  dailyPrice: 35000,
  weeklyDiscountPercent: 10,
  depositAmount: 200000,
  driverOption: 'BOTH',
  driverDailyPrice: 10000,
  ...overrides,
});

let cotonouId: string;
describe('Annonces de véhicules (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Awaited<ReturnType<typeof createUser>>;
  const http = () => request(app.getHttpServer());

  const create = (body: object, cookie = owner.cookie) =>
    http().post('/api/v1/vehicles').set('Cookie', cookie).send(body);

  const verifyIdentity = async (userId: string) => {
    const file = await prisma.storedFile.create({
      data: {
        ownerId: userId,
        purpose: 'IDENTITY_DOCUMENT',
        contentType: 'image/jpeg',
        size: 10,
        sha256: randomBytes(32).toString('hex'),
        storageKey: `private/${userId}/${randomUUID()}`,
      },
    });
    await prisma.verificationRequest.create({
      data: {
        kind: 'IDENTITY',
        applicantId: userId,
        documentType: 'PASSPORT',
        status: 'APPROVED',
        reviewedAt: new Date(),
        documents: { create: [{ role: 'FRONT', fileId: file.id }] },
      },
    });
  };

  const documents = async (cookie = owner.cookie) => {
    const upload = async () =>
      (
        await http()
          .post('/api/v1/files')
          .set('Cookie', cookie)
          .field('purpose', 'VEHICLE_DOCUMENT')
          .attach('file', JPEG, 'document.jpg')
          .expect(201)
      ).body.id as string;
    return {
      insuranceExpiresOn: `${new Date().getUTCFullYear() + 1}-06-30`,
      inspectionExpiresOn: `${new Date().getUTCFullYear() + 1}-03-31`,
      documents: [
        { role: 'REGISTRATION_CERTIFICATE', fileId: await upload() },
        { role: 'INSURANCE', fileId: await upload() },
        { role: 'TECHNICAL_INSPECTION', fileId: await upload() },
      ],
    };
  };

  const addPhotos = async (vehicleId: string, views = ['FRONT', 'BACK', 'SIDE', 'INTERIOR']) => {
    for (const view of views) {
      await http()
        .post(`/api/v1/vehicles/${vehicleId}/photos`)
        .set('Cookie', owner.cookie)
        .field('view', view)
        .attach('file', JPEG, 'photo.jpg')
        .expect(201);
    }
  };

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('crée un brouillon au nom du propriétaire, plaque en majuscules', async () => {
    const res = await create(listing()).expect(201);
    expect(res.body).toMatchObject({
      status: 'DRAFT',
      ownerUserId: owner.user.id,
      agencyId: null,
      registrationNumber: 'AB 1234 RB',
      currency: 'XOF',
      photoCount: 0,
      monthlyDiscountPercent: null,
      dailyMileageLimitKm: null,
    });
    expect(await prisma.auditEvent.count({ where: { action: 'vehicle.created' } })).toBe(1);

    const mine = await http().get('/api/v1/vehicles/mine').set('Cookie', owner.cookie).expect(200);
    expect(mine.body.map((v: { id: string }) => v.id)).toEqual([res.body.id]);
  });

  it('demande le rôle propriétaire pour un véhicule personnel', async () => {
    const renter = await createUser(app);
    const res = await create(listing(), renter.cookie).expect(403);
    expect(res.body.code).toBe('OWNER_ROLE_REQUIRED');
  });

  it('valide les champs et la cohérence du supplément chauffeur', async () => {
    const invalid = await create(listing({ dailyPrice: 99.5, year: 1975, seats: 0 })).expect(400);
    expect(invalid.body.message).toEqual(
      expect.arrayContaining([
        'dailyPrice: montant en francs CFA entiers attendu',
        'year: année 1980 minimum',
        'seats: 1 place minimum',
      ]),
    );
    expect((await create(listing({ driverDailyPrice: null })).expect(400)).body.message).toBe(
      'driverDailyPrice: indiquez le supplément chauffeur par jour',
    );
    expect(
      (await create(listing({ driverOption: 'WITHOUT_DRIVER' })).expect(400)).body.message,
    ).toBe('driverDailyPrice: sans objet pour un véhicule loué sans chauffeur');
    await create(listing({ registrationNumber: 'a!' })).expect(400);
  });

  it('refuse une plaque déjà proposée dans une annonce active', async () => {
    await create(listing()).expect(201);
    const res = await create(listing({ registrationNumber: 'AB 1234 RB' })).expect(409);
    expect(res.body.message).toBe(
      'registrationNumber: cette immatriculation est déjà proposée dans une autre annonce',
    );
  });

  it('crée et liste les véhicules d’une agence pour son titulaire et son gérant', async () => {
    const manager = await createUser(app);
    const outsider = await createUser(app, { roles: ['RENTER', 'OWNER'] });
    const agency = await prisma.agency.create({
      data: {
        name: 'Bill car',
        phone: '+2290196000001',
        city: 'Cotonou',
        createdById: owner.user.id,
        members: {
          create: [
            { userId: owner.user.id, role: 'OWNER' },
            { userId: manager.user.id, role: 'MANAGER' },
          ],
        },
      },
    });
    const res = await create(listing({ agencyId: agency.id }), manager.cookie).expect(201);
    expect(res.body).toMatchObject({ agencyId: agency.id, ownerUserId: null });
    await create(
      listing({ agencyId: agency.id, registrationNumber: 'AB 5555 RB' }),
      outsider.cookie,
    ).expect(404);

    const list = await http()
      .get(`/api/v1/agencies/${agency.id}/vehicles`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(list.body).toHaveLength(1);
    await http().get(`/api/v1/vehicles/${res.body.id}`).set('Cookie', outsider.cookie).expect(404);
  });

  it('modifie le prix librement, sans repasser en vérification', async () => {
    const { body } = await create(listing()).expect(201);
    await prisma.vehicle.update({
      where: { id: body.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    const res = await http()
      .patch(`/api/v1/vehicles/${body.id}`)
      .set('Cookie', owner.cookie)
      .send({
        dailyPrice: 30000,
        description: null,
        driverOption: 'WITHOUT_DRIVER',
        driverDailyPrice: null,
      })
      .expect(200);
    expect(res.body).toMatchObject({ status: 'PUBLISHED', dailyPrice: 30000, description: null });
  });

  it('renvoie en brouillon une annonce publiée dont l’immatriculation change', async () => {
    const { body } = await create(listing()).expect(201);
    await prisma.vehicle.update({
      where: { id: body.id },
      data: {
        status: 'SUSPENDED',
        publishedAt: new Date(),
        suspendedAt: new Date(),
        suspensionReason: 'Assurance expirée',
      },
    });
    const res = await http()
      .patch(`/api/v1/vehicles/${body.id}`)
      .set('Cookie', owner.cookie)
      .send({ registrationNumber: 'AB 9999 RB' })
      .expect(200);
    expect(res.body).toMatchObject({
      status: 'DRAFT',
      suspendedAt: null,
      suspensionReason: null,
    });
    expect(await prisma.auditEvent.count({ where: { action: 'vehicle.documents_required' } })).toBe(
      1,
    );
  });

  it('envoie un brouillon en vérification une fois l’identité vérifiée et les photos complètes', async () => {
    const { body } = await create(listing()).expect(201);
    const files = await documents();
    const submit = () =>
      http().post(`/api/v1/vehicles/${body.id}/submit`).set('Cookie', owner.cookie).send(files);

    expect((await submit().expect(403)).body.code).toBe('IDENTITY_NOT_VERIFIED');
    await verifyIdentity(owner.user.id);

    await addPhotos(body.id, ['FRONT', 'BACK', 'SIDE']);
    const incomplete = await submit().expect(403);
    expect(incomplete.body).toMatchObject({
      code: 'VEHICLE_INCOMPLETE',
      message: 'Annonce incomplète : photos manquantes : l’intérieur.',
    });

    await addPhotos(body.id, ['INTERIOR']);
    expect((await submit().expect(200)).body).toMatchObject({ status: 'IN_REVIEW', photoCount: 4 });
    await submit().expect(409);
  });

  it('exige une agence vérifiée pour envoyer ses véhicules en vérification', async () => {
    const agency = await prisma.agency.create({
      data: {
        name: 'Bill car',
        phone: '+2290196000001',
        city: 'Cotonou',
        createdById: owner.user.id,
        members: { create: { userId: owner.user.id, role: 'OWNER' } },
      },
    });
    const { body } = await create(listing({ agencyId: agency.id })).expect(201);
    await addPhotos(body.id);
    const files = await documents();
    const res = await http()
      .post(`/api/v1/vehicles/${body.id}/submit`)
      .set('Cookie', owner.cookie)
      .send(files)
      .expect(403);
    expect(res.body.code).toBe('AGENCY_NOT_VERIFIED');

    await prisma.agency.update({ where: { id: agency.id }, data: { status: 'VERIFIED' } });
    await http()
      .post(`/api/v1/vehicles/${body.id}/submit`)
      .set('Cookie', owner.cookie)
      .send(files)
      .expect(200);
  });

  it('archive une annonce définitivement et libère sa plaque', async () => {
    const { body } = await create(listing()).expect(201);
    const archived = await http()
      .post(`/api/v1/vehicles/${body.id}/archive`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(archived.body.status).toBe('ARCHIVED');
    await http()
      .post(`/api/v1/vehicles/${body.id}/archive`)
      .set('Cookie', owner.cookie)
      .expect(409);
    await http()
      .patch(`/api/v1/vehicles/${body.id}`)
      .set('Cookie', owner.cookie)
      .send({ dailyPrice: 1000 })
      .expect(409);
    await create(listing()).expect(201);
  });
});
