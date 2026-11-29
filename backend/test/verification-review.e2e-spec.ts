import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2048, 1)]);

const inYears = (years: number) => {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date.toISOString().slice(0, 10);
};

describe('Examen des dossiers par l’administration (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: Awaited<ReturnType<typeof createUser>>;
  const http = () => request(app.getHttpServer());

  const upload = async (cookie: string, purpose: string) =>
    (
      await http()
        .post('/api/v1/files')
        .set('Cookie', cookie)
        .field('purpose', purpose)
        .attach('file', JPEG, 'piece.jpg')
        .expect(201)
    ).body.id as string;

  const submitPassport = async (cookie: string) =>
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

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetState(app);
    admin = await createUser(app, { roles: ['ADMIN'], firstName: 'Admin' });
  });

  afterAll(async () => {
    await app.close();
  });

  it('réserve l’examen aux administrateurs', async () => {
    const renter = await createUser(app);
    const id = await submitPassport(renter.cookie);
    await http().get('/api/v1/admin/verifications').expect(401);
    await http().get('/api/v1/admin/verifications').set('Cookie', renter.cookie).expect(403);
    await http()
      .post(`/api/v1/admin/verifications/${id}/approve`)
      .set('Cookie', renter.cookie)
      .expect(403);
  });

  it('présente la file d’attente du plus ancien au plus récent, page par page', async () => {
    const first = await createUser(app, { firstName: 'Aïcha' });
    const second = await createUser(app, { firstName: 'Brice' });
    const third = await createUser(app, { firstName: 'Carine' });
    const ids = [
      await submitPassport(first.cookie),
      await submitPassport(second.cookie),
      await submitPassport(third.cookie),
    ];

    const page1 = await http()
      .get('/api/v1/admin/verifications?limit=2')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(page1.body.data.map((r: { id: string }) => r.id)).toEqual(ids.slice(0, 2));
    expect(page1.body.data[0]).toMatchObject({
      kind: 'IDENTITY',
      status: 'PENDING',
      applicant: { firstName: 'Aïcha' },
      agency: null,
    });

    const page2 = await http()
      .get(`/api/v1/admin/verifications?limit=2&cursor=${page1.body.nextCursor}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(page2.body.data.map((r: { id: string }) => r.id)).toEqual([ids[2]]);
    expect(page2.body.nextCursor).toBeNull();

    const agencies = await http()
      .get('/api/v1/admin/verifications?kind=AGENCY')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(agencies.body.data).toEqual([]);
  });

  it('ouvre un dossier avec des liens temporaires vers les pièces, et trace la consultation', async () => {
    const renter = await createUser(app);
    const id = await submitPassport(renter.cookie);
    const res = await http()
      .get(`/api/v1/admin/verifications/${id}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(res.body.documents).toHaveLength(2);
    for (const document of res.body.documents) {
      expect(document).toMatchObject({ contentType: 'image/jpeg', size: JPEG.length });
      expect(document.url).toMatch(/^memory:\/\/private\//);
    }
    expect(res.body.ownerIdentityStatus).toBeNull();
    expect(
      await prisma.auditEvent.count({
        where: { action: 'verification.viewed', actorId: admin.user.id, targetId: id },
      }),
    ).toBe(1);
  });

  it('valide un dossier, puis le retire de la file', async () => {
    const renter = await createUser(app);
    const id = await submitPassport(renter.cookie);
    const res = await http()
      .post(`/api/v1/admin/verifications/${id}/approve`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(res.body.status).toBe('APPROVED');

    const queue = await http().get('/api/v1/admin/verifications').set('Cookie', admin.cookie);
    expect(queue.body.data).toEqual([]);
    const approved = await http()
      .get('/api/v1/admin/verifications?status=APPROVED')
      .set('Cookie', admin.cookie);
    expect(approved.body.data[0]).toMatchObject({ id, reviewedById: admin.user.id });

    await http()
      .post(`/api/v1/admin/verifications/${id}/reject`)
      .set('Cookie', admin.cookie)
      .send({ reason: 'UNREADABLE' })
      .expect(409);
    const me = await http().get('/api/v1/verification/me').set('Cookie', renter.cookie);
    expect(me.body.identity.status).toBe('VERIFIED');
  });

  it('refuse avec un motif valide et montre le message à la personne', async () => {
    const renter = await createUser(app);
    const id = await submitPassport(renter.cookie);
    const reject = (body: object) =>
      http()
        .post(`/api/v1/admin/verifications/${id}/reject`)
        .set('Cookie', admin.cookie)
        .send(body);

    await reject({ reason: 'AUTRE' }).expect(400);
    const noNote = await reject({ reason: 'OTHER' }).expect(400);
    expect(noNote.body.message).toBe('note: précisez le motif du refus');

    await reject({
      reason: 'SELFIE_MISMATCH',
      note: 'Le visage doit être entièrement visible.',
    }).expect(200);
    const me = await http().get('/api/v1/verification/me').set('Cookie', renter.cookie);
    expect(me.body.identity).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'SELFIE_MISMATCH',
      reviewerNote: 'Le visage doit être entièrement visible.',
    });
  });

  it('interdit à un administrateur d’examiner son propre dossier', async () => {
    const id = await submitPassport(admin.cookie);
    await http()
      .post(`/api/v1/admin/verifications/${id}/approve`)
      .set('Cookie', admin.cookie)
      .expect(403);
  });

  it('répond 404 pour un dossier inconnu', async () => {
    await http()
      .get('/api/v1/admin/verifications/0195f7a2-0000-7000-8000-000000000000')
      .set('Cookie', admin.cookie)
      .expect(404);
  });
});
