import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { EmailSender } from '../src/email/email-sender.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { FakeEmailSender } from './support/fake-email.sender.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { clearRateLimits, resetState } from './support/reset.js';
import { createUser, DEFAULT_PASSWORD, openSession } from './support/users.js';

const phone = '+2290197000000';

describe('Profil (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const sms = new FakeSmsSender();
  const mail = new FakeEmailSender();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SmsSender)
      .useValue(sms)
      .overrideProvider(EmailSender)
      .useValue(mail)
      .compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetState(app);
    sms.clear();
    mail.clear();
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

    it('ignore une adresse e-mail envoyée avec le profil', async () => {
      const { user, cookie } = await createUser(app, { phone });
      await http()
        .patch('/api/v1/users/me')
        .set('Cookie', cookie)
        .send({ firstName: 'Koffi', email: 'autre@example.com' })
        .expect(200);
      const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(updated.email).toBe(user.email);
    });
  });

  describe('changement d’adresse e-mail', () => {
    it('change d’adresse après confirmation par un code envoyé à la nouvelle', async () => {
      const { user, cookie } = await createUser(app, { email: 'ancienne@example.com' });
      await http()
        .post('/api/v1/users/me/email/request-code')
        .set('Cookie', cookie)
        .send({ email: 'Nouvelle@Example.com' })
        .expect(202);
      expect(mail.sent.map((message) => message.to)).toEqual(['nouvelle@example.com']);

      const unchanged = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(unchanged.email).toBe('ancienne@example.com');

      const res = await http()
        .post('/api/v1/users/me/email')
        .set('Cookie', cookie)
        .send({ email: 'nouvelle@example.com', code: mail.lastCodeFor('nouvelle@example.com') })
        .expect(200);
      expect(res.body).toMatchObject({ email: 'nouvelle@example.com', emailVerified: true });
      await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      expect(await prisma.auditEvent.count({ where: { action: 'user.email.changed' } })).toBe(1);
    });

    it('refuse un mauvais code sans changer d’adresse', async () => {
      const { user, cookie } = await createUser(app, { email: 'ancienne@example.com' });
      await http()
        .post('/api/v1/users/me/email')
        .set('Cookie', cookie)
        .send({ email: 'nouvelle@example.com', code: '000000' })
        .expect(400);
      const unchanged = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(unchanged.email).toBe('ancienne@example.com');
    });

    it('refuse une adresse déjà utilisée', async () => {
      await createUser(app, { email: 'pris@example.com' });
      const { cookie } = await createUser(app, { email: 'moi@example.com' });
      await http()
        .post('/api/v1/users/me/email/request-code')
        .set('Cookie', cookie)
        .send({ email: 'pris@example.com' })
        .expect(409);
      expect(mail.sent).toHaveLength(0);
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
        .send({ identifier: phone, password: 'NouveauSecret2027' })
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

  describe('numéro de téléphone', () => {
    it('ajoute un numéro, envoie un code par SMS, puis le marque comme vérifié', async () => {
      const { cookie } = await createUser(app);
      await http()
        .post('/api/v1/users/me/phone')
        .set('Cookie', cookie)
        .send({ phone: '01 97 00 00 00' })
        .expect(202);
      const res = await http()
        .post('/api/v1/users/me/phone/verify')
        .set('Cookie', cookie)
        .send({ code: sms.lastCodeFor(phone) })
        .expect(200);
      expect(res.body).toMatchObject({ phone, phoneVerified: true });
      expect(await prisma.auditEvent.count({ where: { action: 'user.phone.added' } })).toBe(1);
      expect(await prisma.auditEvent.count({ where: { action: 'user.phone.verified' } })).toBe(1);
    });

    it('remet un nouveau numéro en « non vérifié »', async () => {
      const { user, cookie } = await createUser(app, { phone });
      await http()
        .post('/api/v1/users/me/phone')
        .set('Cookie', cookie)
        .send({ phone: '+2290197000002' })
        .expect(202);
      const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(updated).toMatchObject({ phone: '+2290197000002', phoneVerifiedAt: null });
    });

    it('refuse un numéro appartenant à un autre compte', async () => {
      await createUser(app, { phone });
      const { cookie } = await createUser(app);
      const res = await http()
        .post('/api/v1/users/me/phone')
        .set('Cookie', cookie)
        .send({ phone })
        .expect(409);
      expect(res.body.message).toBe('Ce numéro est déjà utilisé par un autre compte.');
      expect(sms.sent).toHaveLength(0);
    });

    it('renvoie un code, et refuse un mauvais code', async () => {
      const { cookie } = await createUser(app, { phone, phoneVerified: false });
      await http().post('/api/v1/users/me/phone/request-code').set('Cookie', cookie).expect(202);
      await clearRateLimits(app);
      const res = await http()
        .post('/api/v1/users/me/phone/verify')
        .set('Cookie', cookie)
        .send({ code: '000000' })
        .expect(400);
      expect(res.body.message).toBe('Code invalide ou expiré.');
    });

    it('demande d’abord un numéro pour renvoyer un code', async () => {
      const { cookie } = await createUser(app);
      await http().post('/api/v1/users/me/phone/request-code').set('Cookie', cookie).expect(422);
    });

    it('répond 409 pour un numéro déjà vérifié, sans envoyer de SMS', async () => {
      const { cookie } = await createUser(app, { phone });
      await http().post('/api/v1/users/me/phone/request-code').set('Cookie', cookie).expect(409);
      expect(sms.sent).toHaveLength(0);
    });
  });

  describe('devenir propriétaire', () => {
    it('exige un numéro vérifié', async () => {
      const { cookie } = await createUser(app);
      const res = await http()
        .post('/api/v1/users/me/roles/owner')
        .set('Cookie', cookie)
        .expect(403);
      expect(res.body.code).toBe('PHONE_NOT_VERIFIED');
    });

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
