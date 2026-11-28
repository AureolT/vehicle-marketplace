import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { VerificationService } from '../src/verification/verification.service.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2048, 1)]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(1024, 32)]);

const inYears = (years: number) => {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date.toISOString().slice(0, 10);
};

describe('Vérification d’une agence (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Awaited<ReturnType<typeof createUser>>;
  let manager: Awaited<ReturnType<typeof createUser>>;
  let admin: Awaited<ReturnType<typeof createUser>>;
  let agencyId: string;
  const http = () => request(app.getHttpServer());

  const upload = async (cookie: string, purpose: string, content = JPEG) =>
    (
      await http()
        .post('/api/v1/files')
        .set('Cookie', cookie)
        .field('purpose', purpose)
        .attach('file', content, 'piece')
        .expect(201)
    ).body.id as string;

  const submitIdentity = async (cookie: string) =>
    (
      await http()
        .post('/api/v1/verification/identity')
        .set('Cookie', cookie)
        .send({
          documentType: 'PASSPORT',
          documentExpiresOn: inYears(5),
          documents: [
            { role: 'FRONT', fileId: await upload(cookie, 'IDENTITY_DOCUMENT') },
            { role: 'SELFIE', fileId: await upload(cookie, 'SELFIE') },
          ],
        })
        .expect(201)
    ).body.id as string;

  const agencyDocuments = async (cookie: string) => ({
    documents: [
      { role: 'RCCM', fileId: await upload(cookie, 'AGENCY_DOCUMENT', PDF) },
      { role: 'IFU', fileId: await upload(cookie, 'AGENCY_DOCUMENT', PDF) },
    ],
  });

  const submitAgency = async (cookie: string, status: number) =>
    http()
      .post(`/api/v1/agencies/${agencyId}/verification`)
      .set('Cookie', cookie)
      .send(await agencyDocuments(cookie))
      .expect(status);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetState(app);
    owner = await createUser(app, { phone: '+2290196000001' });
    manager = await createUser(app, { phone: '+2290196000002' });
    admin = await createUser(app, { roles: ['ADMIN'] });
    agencyId = (
      await prisma.agency.create({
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
      })
    ).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('montre l’état de la vérification aux membres seulement', async () => {
    const res = await http()
      .get(`/api/v1/agencies/${agencyId}/verification`)
      .set('Cookie', manager.cookie)
      .expect(200);
    expect(res.body).toEqual({
      agencyStatus: 'PENDING_VERIFICATION',
      ownerIdentityStatus: 'NONE',
      latestRequest: null,
    });
    const outsider = await createUser(app);
    await http()
      .get(`/api/v1/agencies/${agencyId}/verification`)
      .set('Cookie', outsider.cookie)
      .expect(404);
  });

  it('exige la pièce d’identité du titulaire avant le dossier de l’agence', async () => {
    const res = await submitAgency(owner.cookie, 403);
    expect(res.body.code).toBe('IDENTITY_NOT_VERIFIED');
  });

  it('réserve le dépôt du dossier au titulaire', async () => {
    await submitIdentity(manager.cookie);
    const res = await submitAgency(manager.cookie, 403);
    expect(res.body.message).toBe('Action réservée au titulaire de l’agence.');
  });

  it('refuse un dossier sans IFU', async () => {
    await submitIdentity(owner.cookie);
    const { documents } = await agencyDocuments(owner.cookie);
    const res = await http()
      .post(`/api/v1/agencies/${agencyId}/verification`)
      .set('Cookie', owner.cookie)
      .send({ documents: documents.slice(0, 1) })
      .expect(400);
    expect(res.body.message).toBe('documents: pièces manquantes : IFU');
  });

  it('vérifie l’agence une fois l’identité du titulaire et le dossier validés', async () => {
    const verification = app.get(VerificationService);
    const identityId = await submitIdentity(owner.cookie);
    const created = await submitAgency(owner.cookie, 201);
    expect(created.body).toMatchObject({ kind: 'AGENCY', status: 'PENDING', agencyId });
    await submitAgency(owner.cookie, 409);

    const pending = await http()
      .get(`/api/v1/agencies/${agencyId}/verification`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(pending.body).toMatchObject({
      agencyStatus: 'PENDING_VERIFICATION',
      ownerIdentityStatus: 'PENDING',
      latestRequest: { id: created.body.id, status: 'PENDING' },
    });

    await verification.approve(admin.user.id, identityId, {});
    await verification.approve(admin.user.id, created.body.id, {});
    const done = await http()
      .get(`/api/v1/agencies/${agencyId}/verification`)
      .set('Cookie', manager.cookie)
      .expect(200);
    expect(done.body).toMatchObject({
      agencyStatus: 'VERIFIED',
      ownerIdentityStatus: 'VERIFIED',
      latestRequest: { status: 'APPROVED' },
    });
    const agency = await http()
      .get(`/api/v1/agencies/${agencyId}`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(agency.body.status).toBe('VERIFIED');
  });

  it('refuse le dépôt pour une agence suspendue', async () => {
    await submitIdentity(owner.cookie);
    await prisma.agency.update({ where: { id: agencyId }, data: { status: 'SUSPENDED' } });
    const res = await submitAgency(owner.cookie, 403);
    expect(res.body.message).toBe('Cette agence est suspendue.');
  });
});
