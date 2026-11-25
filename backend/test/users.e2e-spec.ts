import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetState } from './support/reset.js';
import { createUser, DEFAULT_PASSWORD, openSession } from './support/users.js';

const phone = '+2290197000000';

describe('Profil (e2e)', () => {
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
    await app.close();
  });

  it('exige une session', async () => {
    await http().patch('/api/v1/users/me').send({ firstName: 'Koffi' }).expect(401);
  });

  describe('modification du profil', () => {
    it('modifie le prénom et le nom', async () => {
      const { cookie } = await createUser(app, { phone });
      const res = await http()
        .patch('/api/v1/users/me')
        .set('Cookie', cookie)
        .send({ firstName: 'Koffi', lastName: 'Agossou' })
        .expect(200);
      expect(res.body).toMatchObject({
        firstName: 'Koffi',
        lastName: 'Agossou',
        hasPassword: true,
      });
      const event = await prisma.auditEvent.findFirstOrThrow({
        where: { action: 'user.profile.updated' },
      });
      expect(event.metadata).toEqual({ fields: ['firstName', 'lastName'] });
    });

    it('remet une nouvelle adresse e-mail en « non vérifiée »', async () => {
      const { user, cookie } = await createUser(app, { phone });
      await prisma.user.update({
        where: { id: user.id },
        data: { email: 'ancienne@example.com', emailVerifiedAt: new Date() },
      });
      const res = await http()
        .patch('/api/v1/users/me')
        .set('Cookie', cookie)
        .send({ email: 'Nouvelle@Example.com' })
        .expect(200);
      expect(res.body.email).toBe('nouvelle@example.com');
      const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(updated.emailVerifiedAt).toBeNull();
    });

    it('retire l’adresse e-mail avec null', async () => {
      const { user, cookie } = await createUser(app, { phone });
      await prisma.user.update({ where: { id: user.id }, data: { email: 'a@example.com' } });
      const res = await http()
        .patch('/api/v1/users/me')
        .set('Cookie', cookie)
        .send({ email: null })
        .expect(200);
      expect(res.body.email).toBeNull();
    });

    it('refuse une adresse e-mail déjà utilisée', async () => {
      const other = await createUser(app, { phone: '+2290197000001' });
      await prisma.user.update({
        where: { id: other.user.id },
        data: { email: 'pris@example.com' },
      });
      const { cookie } = await createUser(app, { phone });
      await http()
        .patch('/api/v1/users/me')
        .set('Cookie', cookie)
        .send({ email: 'pris@example.com' })
        .expect(409);
    });

    it('refuse une demande vide', async () => {
      const { cookie } = await createUser(app, { phone });
      const res = await http().patch('/api/v1/users/me').set('Cookie', cookie).send({}).expect(400);
      expect(res.body.message).toEqual(['au moins un champ à modifier']);
    });
  });

  describe('mot de passe', () => {
    it('change le mot de passe et ferme les autres sessions, pas la session courante', async () => {
      const { user, cookie } = await createUser(app, { phone });
      const otherDevice = await openSession(app, user.id);

      await http()
        .post('/api/v1/users/me/password')
        .set('Cookie', cookie)
        .send({ currentPassword: DEFAULT_PASSWORD, newPassword: 'NouveauSecret2027' })
        .expect(204);

      await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      await http().get('/api/v1/auth/me').set('Cookie', otherDevice).expect(401);
      await http()
        .post('/api/v1/auth/login')
        .send({ phone, password: 'NouveauSecret2027' })
        .expect(200);
    });

    it('refuse un mot de passe actuel incorrect, puis bloque après 5 erreurs', async () => {
      const { cookie } = await createUser(app, { phone });
      const attempt = (currentPassword: string) =>
        http()
          .post('/api/v1/users/me/password')
          .set('Cookie', cookie)
          .send({ currentPassword, newPassword: 'NouveauSecret2027' });

      const wrong = await attempt('Mauvais!');
      expect(wrong.status).toBe(400);
      expect(wrong.body.message).toBe('Mot de passe actuel incorrect.');
      for (let i = 0; i < 4; i++) expect((await attempt('Mauvais!')).status).toBe(400);
      expect((await attempt(DEFAULT_PASSWORD)).status).toBe(429);
    });

    it('permet de définir un mot de passe sur un compte Google qui n’en a pas', async () => {
      const { cookie } = await createUser(app, { phone, password: null });
      const before = await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      expect(before.body.hasPassword).toBe(false);

      await http()
        .post('/api/v1/users/me/password')
        .set('Cookie', cookie)
        .send({ newPassword: 'PremierSecret2027' })
        .expect(204);

      const after = await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      expect(after.body.hasPassword).toBe(true);
      expect(await prisma.auditEvent.count({ where: { action: 'user.password.set' } })).toBe(1);
    });
  });

  describe('devenir propriétaire', () => {
    it('ajoute le rôle propriétaire une seule fois', async () => {
      const { cookie } = await createUser(app, { phone });
      for (let i = 0; i < 2; i++) {
        const res = await http()
          .post('/api/v1/users/me/roles/owner')
          .set('Cookie', cookie)
          .expect(200);
        expect(res.body.roles).toEqual(['OWNER', 'RENTER']);
      }
      expect(await prisma.auditEvent.count({ where: { action: 'user.role.granted' } })).toBe(1);
    });
  });
});
