import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { CODE_SENT_MESSAGE } from '../src/auth/auth.service.js';
import { errorResponseSchema } from '../src/common/http/error-response.schema.js';
import { configureApp } from '../src/configure-app.js';
import { EmailSender } from '../src/email/email-sender.js';
import { OtpService } from '../src/otp/otp.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { FakeEmailSender } from './support/fake-email.sender.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { clearRateLimits, resetState } from './support/reset.js';
import { createUser, DEFAULT_PASSWORD, openSession } from './support/users.js';

const phone = '+2290197000000';
const email = 'rodrigue@example.com';
const password = 'MonVoyage2026!';
const profile = { firstName: 'Rodrigue', lastName: 'Houngbo' };

describe('Authentification (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const sms = new FakeSmsSender();
  const mail = new FakeEmailSender();

  const http = () => request(app.getHttpServer());
  const agent = () => request.agent(app.getHttpServer());

  const signUp = (extra: Record<string, unknown> = {}) =>
    http()
      .post('/api/v1/auth/signup')
      .send({ ...profile, email, password, ...extra });

  const verify = (identifier = email, code = mail.lastCodeFor(email), client = agent()) =>
    client.post('/api/v1/auth/email/verify').send({ identifier, code });

  const login = (identifier: string, secret = password) =>
    http().post('/api/v1/auth/login').send({ identifier, password: secret });

  async function signUpAndConfirm() {
    await signUp().expect(202);
    const client = agent();
    const res = await verify(email, mail.lastCodeFor(email), client).expect(200);
    return { client, res };
  }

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

  describe('inscription par e-mail', () => {
    it('crée le compte sans l’ouvrir et envoie un code par e-mail, sans SMS', async () => {
      const res = await signUp({ email: ' Rodrigue@Example.COM ' }).expect(202);
      expect(res.body.message).toBe(
        'Un code de confirmation vient d’être envoyé à rodrigue@example.com.',
      );
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(mail.sent).toEqual([expect.objectContaining({ to: email })]);
      expect(sms.sent).toHaveLength(0);

      const user = await prisma.user.findUniqueOrThrow({ where: { email } });
      expect(user).toMatchObject({ phone: null, emailVerifiedAt: null });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    });

    it('ouvre la session une fois le code saisi', async () => {
      await signUp().expect(202);
      const client = agent();
      const res = await verify(email, mail.lastCodeFor(email), client).expect(200);
      expect(res.body).toMatchObject({
        email,
        emailVerified: true,
        phone: null,
        phoneVerified: false,
        ...profile,
        roles: ['RENTER'],
        hasPassword: true,
      });
      const cookie = res.headers['set-cookie']?.[0] ?? '';
      expect(cookie).toMatch(new RegExp(`^${SESSION_COOKIE}=`));
      expect(cookie).toMatch(/HttpOnly/i);
      await client.get('/api/v1/auth/me').expect(200);
      expect(await prisma.auditEvent.count({ where: { action: 'auth.email.verified' } })).toBe(1);
    });

    it('refuse un code faux sans ouvrir de session', async () => {
      await signUp().expect(202);
      const res = await verify(email, '000000').expect(400);
      expect(res.body.message).toBe('Code invalide ou expiré.');
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('bloque la connexion tant que l’e-mail n’est pas confirmé, et renvoie un code', async () => {
      await signUp().expect(202);
      await clearRateLimits(app);
      mail.clear();
      const res = await login(email).expect(403);
      expect(res.body).toMatchObject({
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Confirmez votre adresse e-mail : un code vient de vous être envoyé.',
      });
      expect(errorResponseSchema.safeParse(res.body).success).toBe(true);
      await verify(email, mail.lastCodeFor(email)).expect(200);
      await login(email).expect(200);
    });

    it('n’envoie pas de nouveau code à la connexion si le précédent date de moins d’une minute', async () => {
      await signUp().expect(202);
      const res = await login(email).expect(403);
      expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
      expect(mail.sent).toHaveLength(1);
    });

    it('refuse une session existante d’un compte à l’e-mail non confirmé', async () => {
      const { user } = await createUser(app, { emailVerified: false });
      const cookie = await openSession(app, user.id);
      await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
    });

    it('liste les champs invalides ou manquants', async () => {
      const res = await http()
        .post('/api/v1/auth/signup')
        .send({ email: 'pas-une-adresse', password: 'court', firstName: '' })
        .expect(400);
      expect(res.body.message).toEqual(
        expect.arrayContaining([
          'email: adresse e-mail invalide',
          'password: 8 caractères minimum',
          'firstName: obligatoire',
        ]),
      );
    });

    it('n’attribue aucun rôle envoyé dans la requête', async () => {
      await signUp({ roles: ['ADMIN'], role: 'ADMIN' }).expect(202);
      const res = await verify().expect(200);
      expect(res.body.roles).toEqual(['RENTER']);
    });

    it('refuse une adresse déjà confirmée', async () => {
      await signUpAndConfirm();
      const res = await signUp({ email: 'RODRIGUE@example.com' }).expect(409);
      expect(res.body.message).toBe('Cette adresse e-mail est déjà utilisée.');
    });

    it('laisse le vrai titulaire reprendre une inscription jamais confirmée', async () => {
      await signUp({ password: 'MotDePasseDuSquatteur' }).expect(202);
      await clearRateLimits(app);
      await signUp({ firstName: 'Aïcha' }).expect(202);
      await verify().expect(200);
      await login(email, 'MotDePasseDuSquatteur').expect(401);
      const res = await login(email).expect(200);
      expect(res.body.firstName).toBe('Aïcha');
      expect(await prisma.user.count()).toBe(1);
      expect(await prisma.auditEvent.count({ where: { action: 'auth.signup.restarted' } })).toBe(1);
    });

    it('renvoie le code sur demande, sans révéler si le compte existe', async () => {
      await signUp().expect(202);
      await clearRateLimits(app);
      mail.clear();
      const known = await http()
        .post('/api/v1/auth/email/request-code')
        .send({ identifier: email })
        .expect(202);
      const unknown = await http()
        .post('/api/v1/auth/email/request-code')
        .send({ identifier: 'inconnu@example.com' })
        .expect(202);
      expect(known.body).toEqual({ message: CODE_SENT_MESSAGE });
      expect(unknown.body).toEqual(known.body);
      expect(mail.sent.map((message) => message.to)).toEqual([email]);
    });

    it('limite le nombre d’inscriptions par adresse IP', async () => {
      for (let i = 0; i < 10; i++) {
        await http()
          .post('/api/v1/auth/signup')
          .set('X-Forwarded-For', '41.85.160.12')
          .send({ ...profile, password, email: `c${i}@example.com` })
          .expect(202);
      }
      const res = await http()
        .post('/api/v1/auth/signup')
        .set('X-Forwarded-For', '41.85.160.12')
        .send({ ...profile, password, email: 'c10@example.com' })
        .expect(429);
      expect(res.body.message).toMatch(/Trop d'inscriptions/);
    });
  });

  describe('connexion', () => {
    beforeEach(async () => {
      await createUser(app, { email, phone, ...profile });
    });

    it('ouvre une session avec l’e-mail ou le numéro', async () => {
      const client = agent();
      const res = await client
        .post('/api/v1/auth/login')
        .send({ identifier: ' Rodrigue@EXAMPLE.com ', password: DEFAULT_PASSWORD })
        .expect(200);
      expect(res.body).toMatchObject({ email, phone });
      await client.get('/api/v1/auth/me').expect(200);
      await login('01 97 00 00 00', DEFAULT_PASSWORD).expect(200);
    });

    it('renvoie le même message pour un mauvais mot de passe et un identifiant inconnu', async () => {
      const wrongPassword = await login(phone, 'MauvaisMotDePasse').expect(401);
      const unknownPhone = await login('+2290197009999').expect(401);
      const unknownEmail = await login('inconnu@example.com').expect(401);
      expect(wrongPassword.body).toEqual(unknownPhone.body);
      expect(wrongPassword.body).toEqual(unknownEmail.body);
      expect(wrongPassword.body.message).toBe('Identifiant ou mot de passe incorrect.');
    });

    it('signale un identifiant mal formé', async () => {
      expect((await login('123').expect(400)).body.message).toEqual([
        'identifier: numéro de mobile invalide',
      ]);
      expect((await login('01 97 00 00 0a').expect(400)).body.message).toEqual([
        'identifier: le numéro ne doit contenir que des chiffres',
      ]);
      expect((await login('rodrigue@').expect(400)).body.message).toEqual([
        'identifier: adresse e-mail invalide',
      ]);
    });

    it('bloque après 5 échecs, même avec le bon mot de passe ensuite', async () => {
      for (let i = 0; i < 5; i++) await login(email, 'Mauvais!').expect(401);
      const res = await login(email, DEFAULT_PASSWORD).expect(429);
      expect(res.body.message).toMatch(/Trop de tentatives de connexion/);
    });

    it('refuse la connexion à un compte suspendu', async () => {
      await prisma.user.update({ where: { phone }, data: { status: 'SUSPENDED' } });
      await login(phone, DEFAULT_PASSWORD).expect(403);
    });

    it("enregistre l'adresse IP du visiteur transmise par l'intermédiaire de confiance", async () => {
      await http()
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', '41.85.160.12')
        .send({ identifier: phone, password: 'Mauvais!' })
        .expect(401);
      const event = await prisma.auditEvent.findFirstOrThrow({
        where: { action: 'auth.login.failed' },
      });
      expect(event).toMatchObject({
        ipAddress: '41.85.160.12',
        targetType: 'phone',
        targetId: phone,
      });
    });
  });

  describe('session', () => {
    it("refuse /me sans session, avec le format d'erreur commun", async () => {
      const res = await http().get('/api/v1/auth/me').expect(401);
      expect(errorResponseSchema.safeParse(res.body).success).toBe(true);
      expect(res.body.message).toBe('Authentification requise.');
    });

    it('refuse un jeton de session inventé', async () => {
      await http()
        .get('/api/v1/auth/me')
        .set('Cookie', `${SESSION_COOKIE}=jeton-invente`)
        .expect(401);
    });

    it('révoque la session à la déconnexion', async () => {
      const { client, res } = await signUpAndConfirm();
      const cookie = res.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
      await client.post('/api/v1/auth/logout').expect(204);
      await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
    });

    it("invalide les sessions d'un compte suspendu", async () => {
      const { client } = await signUpAndConfirm();
      await prisma.user.update({ where: { email }, data: { status: 'SUSPENDED' } });
      await client.get('/api/v1/auth/me').expect(401);
    });
  });

  describe('mot de passe oublié', () => {
    const requestReset = (identifier: string) =>
      http().post('/api/v1/auth/password/request-code').send({ identifier }).expect(202);
    const reset = (identifier: string, code: string, newPassword = 'NouveauSecret2027') =>
      http().post('/api/v1/auth/password/reset').send({ identifier, code, password: newPassword });

    it('réinitialise par e-mail et révoque toutes les sessions', async () => {
      const { cookie } = await createUser(app, { email, ...profile });
      await requestReset(email);
      expect(sms.sent).toHaveLength(0);
      await reset(email, mail.lastCodeFor(email)).expect(204);
      await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
      await login(email, DEFAULT_PASSWORD).expect(401);
      await login(email, 'NouveauSecret2027').expect(200);
    });

    it('réinitialise par SMS avec le numéro, et vérifie le numéro', async () => {
      await createUser(app, { email, phone, phoneVerified: false });
      await requestReset('01 97 00 00 00');
      expect(mail.sent).toHaveLength(0);
      await reset(phone, sms.lastCodeFor(phone)).expect(204);
      const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
      expect(user.phoneVerifiedAt).toBeInstanceOf(Date);
    });

    it('confirme l’e-mail d’une inscription restée en attente', async () => {
      await signUp().expect(202);
      await clearRateLimits(app);
      await requestReset(email);
      await reset(email, mail.lastCodeFor(email)).expect(204);
      await login(email, 'NouveauSecret2027').expect(200);
    });

    it('répond de la même façon pour un compte inconnu, sans rien envoyer', async () => {
      const res = await requestReset('inconnu@example.com');
      expect(res.body).toEqual({ message: CODE_SENT_MESSAGE });
      expect(mail.sent).toHaveLength(0);
      expect(sms.sent).toHaveLength(0);
    });

    it('refuse un code de vérification du numéro pour réinitialiser le mot de passe', async () => {
      await createUser(app, { email, phone });
      await app
        .get(OtpService)
        .request({ channel: 'SMS', recipient: phone, purpose: 'PHONE_VERIFICATION' });
      await reset(phone, sms.lastCodeFor(phone)).expect(400);
    });
  });
});
