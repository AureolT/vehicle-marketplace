import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { VerificationService } from '../src/verification/verification.service.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2048, 1)]);

const inYears = (years: number) => {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date.toISOString().slice(0, 10);
};

describe('Vérification d’une personne (e2e)', () => {
  let app: INestApplication<App>;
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

  const identityBody = async (cookie: string) => ({
    documentType: 'NATIONAL_ID_CARD',
    documentExpiresOn: inYears(5),
    documents: [
      { role: 'FRONT', fileId: await upload(cookie, 'IDENTITY_DOCUMENT') },
      { role: 'BACK', fileId: await upload(cookie, 'IDENTITY_DOCUMENT') },
      { role: 'SELFIE', fileId: await upload(cookie, 'SELFIE') },
    ],
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
  });

  beforeEach(async () => {
    await resetState(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('exige une session', async () => {
    await http().get('/api/v1/verification/me').expect(401);
    await http().post('/api/v1/verification/identity').send({}).expect(401);
  });

  it('indique qu’aucune vérification n’a encore été faite', async () => {
    const { cookie } = await createUser(app);
    const res = await http().get('/api/v1/verification/me').set('Cookie', cookie).expect(200);
    expect(res.body).toEqual({
      identity: {
        status: 'NONE',
        requestId: null,
        documentExpiresOn: null,
        rejectionReason: null,
        reviewerNote: null,
      },
      driverLicense: {
        status: 'NONE',
        requestId: null,
        documentExpiresOn: null,
        rejectionReason: null,
        reviewerNote: null,
      },
    });
  });

  it('dépose un dossier d’identité, visible en attente puis vérifié', async () => {
    const { cookie } = await createUser(app);
    const admin = await createUser(app, { roles: ['ADMIN'] });
    const body = await identityBody(cookie);

    const created = await http()
      .post('/api/v1/verification/identity')
      .set('Cookie', cookie)
      .send(body)
      .expect(201);
    expect(created.body).toMatchObject({
      kind: 'IDENTITY',
      status: 'PENDING',
      documentType: 'NATIONAL_ID_CARD',
      documentExpiresOn: body.documentExpiresOn,
    });

    const pending = await http().get('/api/v1/verification/me').set('Cookie', cookie).expect(200);
    expect(pending.body.identity).toMatchObject({ status: 'PENDING', requestId: created.body.id });

    await http()
      .post('/api/v1/verification/identity')
      .set('Cookie', cookie)
      .send(await identityBody(cookie))
      .expect(409);

    await app.get(VerificationService).approve(admin.user.id, created.body.id, {});
    const verified = await http().get('/api/v1/verification/me').set('Cookie', cookie).expect(200);
    expect(verified.body.identity.status).toBe('VERIFIED');
    expect(verified.body.driverLicense.status).toBe('NONE');
  });

  it('refuse un corps invalide : pièce manquante, date mal formée ou expirée, type inconnu', async () => {
    const { cookie } = await createUser(app);
    const body = await identityBody(cookie);
    const send = (payload: object) =>
      http().post('/api/v1/verification/identity').set('Cookie', cookie).send(payload).expect(400);

    expect((await send({ ...body, documents: body.documents.slice(0, 2) })).body.message).toBe(
      'documents: pièces manquantes : SELFIE',
    );
    expect((await send({ ...body, documentExpiresOn: '14/05/2031' })).body.message).toEqual([
      expect.stringMatching(/^documentExpiresOn: /),
    ]);
    expect((await send({ ...body, documentExpiresOn: inYears(-1) })).body.message).toBe(
      'documentExpiresOn: la pièce est expirée',
    );
    expect((await send({ ...body, documentType: 'BENIN_DRIVER_LICENSE' })).body.message).toEqual([
      expect.stringMatching(/^documentType: /),
    ]);
    const { documentExpiresOn: _omitted, ...withoutDate } = body;
    expect((await send(withoutDate)).body.message).toEqual([
      expect.stringMatching(/^documentExpiresOn: /),
    ]);
  });

  it('refuse les fichiers d’un autre compte', async () => {
    const owner = await createUser(app);
    const other = await createUser(app);
    const res = await http()
      .post('/api/v1/verification/identity')
      .set('Cookie', other.cookie)
      .send(await identityBody(owner.cookie))
      .expect(400);
    expect(res.body.message).toBe('documents: fichier introuvable');
  });

  it('dépose un permis international avec le seul recto', async () => {
    const { cookie } = await createUser(app);
    const res = await http()
      .post('/api/v1/verification/driver-license')
      .set('Cookie', cookie)
      .send({
        documentType: 'INTERNATIONAL_DRIVER_LICENSE',
        documentExpiresOn: inYears(1),
        documents: [{ role: 'FRONT', fileId: await upload(cookie, 'DRIVER_LICENSE') }],
      })
      .expect(201);
    expect(res.body).toMatchObject({ kind: 'DRIVER_LICENSE', status: 'PENDING' });

    const me = await http().get('/api/v1/verification/me').set('Cookie', cookie).expect(200);
    expect(me.body.driverLicense.status).toBe('PENDING');
  });

  it('montre un dossier refusé avec son motif, au seul demandeur', async () => {
    const owner = await createUser(app);
    const other = await createUser(app);
    const admin = await createUser(app, { roles: ['ADMIN'] });
    const { body } = await http()
      .post('/api/v1/verification/identity')
      .set('Cookie', owner.cookie)
      .send(await identityBody(owner.cookie))
      .expect(201);
    await app
      .get(VerificationService)
      .reject(admin.user.id, body.id, { reason: 'UNREADABLE', note: 'Photo floue.' }, {});

    const res = await http()
      .get(`/api/v1/verification/requests/${body.id}`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(res.body).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'UNREADABLE',
      reviewerNote: 'Photo floue.',
    });
    expect(res.body).not.toHaveProperty('reviewedById');

    await http()
      .get(`/api/v1/verification/requests/${body.id}`)
      .set('Cookie', other.cookie)
      .expect(404);
    const me = await http().get('/api/v1/verification/me').set('Cookie', owner.cookie).expect(200);
    expect(me.body.identity).toMatchObject({ status: 'REJECTED', reviewerNote: 'Photo floue.' });
  });
});
