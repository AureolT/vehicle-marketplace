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
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(512, 32)]);
const nextYear = new Date().getUTCFullYear() + 1;

let cotonouId: string;
describe('Documents du véhicule (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Awaited<ReturnType<typeof createUser>>;
  let admin: Awaited<ReturnType<typeof createUser>>;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());

  const uploadDocument = async (content = PDF) =>
    (
      await http()
        .post('/api/v1/files')
        .set('Cookie', owner.cookie)
        .field('purpose', 'VEHICLE_DOCUMENT')
        .attach('file', content, 'document')
        .expect(201)
    ).body.id as string;

  const dossier = async (overrides: Record<string, unknown> = {}) => ({
    insuranceExpiresOn: `${nextYear}-06-30`,
    inspectionExpiresOn: `${nextYear}-03-31`,
    documents: [
      { role: 'REGISTRATION_CERTIFICATE', fileId: await uploadDocument() },
      { role: 'INSURANCE', fileId: await uploadDocument(JPEG) },
      { role: 'TECHNICAL_INSPECTION', fileId: await uploadDocument() },
    ],
    ...overrides,
  });

  const submit = (body: object) =>
    http().post(`/api/v1/vehicles/${vehicleId}/submit`).set('Cookie', owner.cookie).send(body);

  const pendingRequestId = async () =>
    (
      await prisma.verificationRequest.findFirstOrThrow({
        where: { vehicleId, status: 'PENDING' },
      })
    ).id;

  const vehicleStatus = async () =>
    (await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleId } })).status;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    cotonouId = await cityId(app);
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetState(app);
    owner = await createUser(app, { roles: ['RENTER', 'OWNER'], firstName: 'Koffi' });
    admin = await createUser(app, { roles: ['ADMIN'] });
    const identityFile = await prisma.storedFile.create({
      data: {
        ownerId: owner.user.id,
        purpose: 'IDENTITY_DOCUMENT',
        contentType: 'image/jpeg',
        size: 10,
        sha256: randomBytes(32).toString('hex'),
        storageKey: `private/${owner.user.id}/${randomUUID()}`,
      },
    });
    await prisma.verificationRequest.create({
      data: {
        kind: 'IDENTITY',
        applicantId: owner.user.id,
        documentType: 'PASSPORT',
        status: 'APPROVED',
        reviewedAt: new Date(),
        documents: { create: [{ role: 'FRONT', fileId: identityFile.id }] },
      },
    });
    const vehicle = await prisma.vehicle.create({
      data: {
        ownerUserId: owner.user.id,
        createdById: owner.user.id,
        category: 'SUV',
        make: 'Toyota',
        model: 'RAV4',
        year: 2019,
        transmission: 'AUTOMATIC',
        fuel: 'PETROL',
        seats: 5,
        airConditioning: true,
        color: 'Gris',
        registrationNumber: 'AB 1234 RB',
        cityId: cotonouId,
        district: 'Fidjrossè',
        dailyPrice: 35000,
        depositAmount: 200000,
        driverOption: 'WITHOUT_DRIVER',
      },
    });
    vehicleId = vehicle.id;
    for (const [position, view] of (['FRONT', 'BACK', 'SIDE', 'INTERIOR'] as const).entries()) {
      await prisma.vehiclePhoto.create({
        data: {
          vehicleId,
          view,
          position,
          contentType: 'image/jpeg',
          size: 10,
          storageKey: `vehicles/${vehicleId}/${randomUUID()}`,
        },
      });
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('crée le dossier du véhicule en même temps que l’annonce passe en vérification', async () => {
    const res = await submit(await dossier()).expect(200);
    expect(res.body.status).toBe('IN_REVIEW');
    const pending = await prisma.verificationRequest.findFirstOrThrow({
      where: { vehicleId },
      include: { documents: true },
    });
    expect(pending).toMatchObject({
      kind: 'VEHICLE',
      status: 'PENDING',
      applicantId: owner.user.id,
    });
    expect(pending.documents.map((d) => d.role).sort()).toEqual([
      'INSURANCE',
      'REGISTRATION_CERTIFICATE',
      'TECHNICAL_INSPECTION',
    ]);
  });

  it('refuse un dossier incomplet ou expiré, et laisse l’annonce en brouillon', async () => {
    const complete = await dossier();
    const missing = await submit({ ...complete, documents: complete.documents.slice(0, 2) }).expect(
      400,
    );
    expect(missing.body.message).toBe('documents: pièces manquantes : TECHNICAL_INSPECTION');
    const expired = await submit({ ...complete, insuranceExpiresOn: '2020-01-31' }).expect(400);
    expect(expired.body.message).toBe('insuranceExpiresOn: l’assurance est expirée');
    expect(await vehicleStatus()).toBe('DRAFT');
    expect(await prisma.verificationRequest.count({ where: { vehicleId } })).toBe(0);
  });

  it('accepte une procuration quand la carte grise est à un autre nom', async () => {
    const complete = await dossier();
    await submit({
      ...complete,
      documents: [
        ...complete.documents,
        { role: 'POWER_OF_ATTORNEY', fileId: await uploadDocument() },
      ],
    }).expect(200);
  });

  it('montre le véhicule et son immatriculation à l’administration', async () => {
    await submit(await dossier()).expect(200);
    const queue = await http()
      .get('/api/v1/admin/verifications?kind=VEHICLE')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(queue.body.data[0]).toMatchObject({
      kind: 'VEHICLE',
      vehicleId,
      insuranceExpiresOn: `${nextYear}-06-30`,
      inspectionExpiresOn: `${nextYear}-03-31`,
      vehicle: { make: 'Toyota', model: 'RAV4', registrationNumber: 'AB 1234 RB' },
    });
    const detail = await http()
      .get(`/api/v1/admin/verifications/${queue.body.data[0].id}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(detail.body.documents).toHaveLength(3);
  });

  it('publie l’annonce quand les documents sont validés, et prévient le propriétaire', async () => {
    await submit(await dossier()).expect(200);
    await http()
      .post(`/api/v1/admin/verifications/${await pendingRequestId()}/approve`)
      .set('Cookie', admin.cookie)
      .expect(200);
    const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleId } });
    expect(vehicle.status).toBe('PUBLISHED');
    expect(vehicle.publishedAt).toBeInstanceOf(Date);
    const notification = await prisma.notification.findFirstOrThrow({
      where: { userId: owner.user.id },
    });
    expect(notification).toMatchObject({
      title: 'Annonce publiée',
      link: `/compte/vehicules/${vehicleId}`,
    });
  });

  it('renvoie l’annonce en brouillon quand les documents sont refusés', async () => {
    await submit(await dossier()).expect(200);
    await http()
      .post(`/api/v1/admin/verifications/${await pendingRequestId()}/reject`)
      .set('Cookie', admin.cookie)
      .send({
        reason: 'DOCUMENT_NOT_ACCEPTED',
        note: 'La carte grise ne correspond pas à la plaque.',
      })
      .expect(200);
    expect(await vehicleStatus()).toBe('DRAFT');
    const notification = await prisma.notification.findFirstOrThrow({
      where: { userId: owner.user.id },
    });
    expect(notification.title).toBe('Annonce à compléter');

    await submit(await dossier()).expect(200);
    expect(await vehicleStatus()).toBe('IN_REVIEW');
  });

  it('clôt le dossier en attente quand l’annonce est archivée', async () => {
    await submit(await dossier()).expect(200);
    const requestId = await pendingRequestId();
    await http()
      .post(`/api/v1/vehicles/${vehicleId}/archive`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(
      await prisma.verificationRequest.findUniqueOrThrow({ where: { id: requestId } }),
    ).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'OTHER',
      reviewerNote: 'Annonce archivée par son gestionnaire.',
    });
    await http()
      .post(`/api/v1/admin/verifications/${requestId}/approve`)
      .set('Cookie', admin.cookie)
      .expect(409);
    expect(await prisma.notification.count()).toBe(0);
  });

  it('n’accepte pas les fichiers envoyés pour un autre usage', async () => {
    const complete = await dossier();
    const selfie = (
      await http()
        .post('/api/v1/files')
        .set('Cookie', owner.cookie)
        .field('purpose', 'SELFIE')
        .attach('file', JPEG, 'selfie.jpg')
        .expect(201)
    ).body.id as string;
    const res = await submit({
      ...complete,
      documents: [
        complete.documents[0],
        complete.documents[1],
        { role: 'TECHNICAL_INSPECTION', fileId: selfie },
      ],
    }).expect(400);
    expect(res.body.message).toBe(
      'documents: le fichier TECHNICAL_INSPECTION n’a pas été envoyé pour cet usage',
    );
  });
});
