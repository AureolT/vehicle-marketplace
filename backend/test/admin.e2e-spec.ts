import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request, { type Response } from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetState } from './support/reset.js';
import { createUser, DEFAULT_PASSWORD } from './support/users.js';

describe('Administration des comptes (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let adminCookie: string;
  let adminId: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetState(app);
    const admin = await createUser(app, {
      phone: '+2290190000000',
      firstName: 'Sêna',
      lastName: 'Admin',
      roles: ['ADMIN'],
    });
    adminCookie = admin.cookie;
    adminId = admin.user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuse un utilisateur sans le rôle ADMIN', async () => {
    const { cookie } = await createUser(app, { phone: '+2290197000000' });
    const res = await http().get('/api/v1/admin/users').set('Cookie', cookie).expect(403);
    expect(res.body.message).toBe('Vous n’avez pas les droits nécessaires pour cette action.');
  });

  it('refuse un visiteur non connecté', async () => {
    await http().get('/api/v1/admin/users').expect(401);
  });

  it('pagine tous les comptes sans doublon, du plus récent au plus ancien', async () => {
    for (let i = 0; i < 5; i++) {
      await createUser(app, { phone: `+22901970000${String(i).padStart(2, '0')}` });
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res: Response = await http()
        .get('/api/v1/admin/users')
        .query({ limit: 2, ...(cursor ? { cursor } : {}) })
        .set('Cookie', adminCookie)
        .expect(200);
      expect(res.body.data.length).toBeLessThanOrEqual(2);
      seen.push(...res.body.data.map((user: { id: string }) => user.id));
      cursor = res.body.nextCursor;
      pages++;
    } while (cursor && pages < 10);

    expect(seen).toHaveLength(6);
    expect(new Set(seen).size).toBe(6);
    expect([...seen].sort().reverse()).toEqual(seen);
  });

  it('recherche par nom ou par numéro', async () => {
    await createUser(app, { phone: '+2290197000011', lastName: 'Dossou' });
    await createUser(app, { phone: '+2290197000022', lastName: 'Agossou' });

    const byName = await http()
      .get('/api/v1/admin/users')
      .query({ search: 'doss' })
      .set('Cookie', adminCookie)
      .expect(200);
    expect(byName.body.data.map((u: { lastName: string }) => u.lastName)).toEqual(['Dossou']);

    const byPhone = await http()
      .get('/api/v1/admin/users')
      .query({ search: '000022' })
      .set('Cookie', adminCookie)
      .expect(200);
    expect(byPhone.body.data.map((u: { phone: string }) => u.phone)).toEqual(['+2290197000022']);
  });

  it('refuse des paramètres de liste invalides', async () => {
    await http()
      .get('/api/v1/admin/users')
      .query({ limit: 500, cursor: 'pas-un-uuid' })
      .set('Cookie', adminCookie)
      .expect(400);
  });

  it('suspend un compte, ferme ses sessions, puis le réactive', async () => {
    const target = await createUser(app, { phone: '+2290197000000' });

    const suspended = await http()
      .patch(`/api/v1/admin/users/${target.user.id}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'SUSPENDED', reason: 'Fraude au paiement signalée' })
      .expect(200);
    expect(suspended.body.status).toBe('SUSPENDED');
    await http().get('/api/v1/auth/me').set('Cookie', target.cookie).expect(401);
    await http()
      .post('/api/v1/auth/login')
      .send({ identifier: '+2290197000000', password: DEFAULT_PASSWORD })
      .expect(403);

    const event = await prisma.auditEvent.findFirstOrThrow({
      where: { action: 'admin.user.suspended' },
    });
    expect(event).toMatchObject({ actorId: adminId, targetId: target.user.id });
    expect(event.metadata).toMatchObject({
      reason: 'Fraude au paiement signalée',
      revokedSessions: 1,
    });

    await http()
      .patch(`/api/v1/admin/users/${target.user.id}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'ACTIVE', reason: 'Vérification effectuée' })
      .expect(200);
    await http()
      .post('/api/v1/auth/login')
      .send({ identifier: '+2290197000000', password: DEFAULT_PASSWORD })
      .expect(200);
  });

  it('interdit de suspendre son propre compte', async () => {
    await http()
      .patch(`/api/v1/admin/users/${adminId}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'SUSPENDED', reason: 'Test' })
      .expect(409);
  });

  it('exige un motif et un identifiant valide', async () => {
    const target = await createUser(app, { phone: '+2290197000000' });
    await http()
      .patch(`/api/v1/admin/users/${target.user.id}/status`)
      .set('Cookie', adminCookie)
      .send({ status: 'SUSPENDED' })
      .expect(400);
    await http()
      .patch('/api/v1/admin/users/pas-un-uuid/status')
      .set('Cookie', adminCookie)
      .send({ status: 'SUSPENDED', reason: 'Fraude' })
      .expect(400);
    await http()
      .patch('/api/v1/admin/users/0190a000-0000-7000-8000-000000000000/status')
      .set('Cookie', adminCookie)
      .send({ status: 'SUSPENDED', reason: 'Fraude' })
      .expect(404);
  });
});
