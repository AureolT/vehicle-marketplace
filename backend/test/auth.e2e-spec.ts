import type { INestApplication } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { CODE_SENT_MESSAGE } from '../src/auth/auth.service.js';
import { errorResponseSchema } from '../src/common/http/error-response.schema.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { REDIS } from '../src/redis/redis.constants.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { resetState } from './support/reset.js';

const phone = '+2290197000000';
const password = 'MonVoyage2026!';
const profile = { firstName: 'Rodrigue', lastName: 'Houngbo' };

describe('Authentification (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const sms = new FakeSmsSender();

  const http = () => request(app.getHttpServer());
  const agent = () => request.agent(app.getHttpServer());

  async function signUp(client = agent(), number = phone, extra: Record<string, string> = {}) {
    await client.post('/api/v1/auth/signup/request-code').send({ phone: number }).expect(202);
    const code = sms.lastCodeFor(number);
    const res = await client
      .post('/api/v1/auth/signup')
      .send({ phone: number, code, password, ...profile, ...extra });
    return { client, res };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SmsSender)
      .useValue(sms)
      .compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetState(app);
    sms.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('inscription', () => {
    it('crée un compte locataire et ouvre une session par cookie sécurisé', async () => {
      const { client, res } = await signUp(agent(), phone, { email: ' Rodrigue@Example.COM ' });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        phone,
        email: 'rodrigue@example.com',
        ...profile,
        roles: ['RENTER'],
      });

      const cookie = res.headers['set-cookie']?.[0] ?? '';
      expect(cookie).toMatch(new RegExp(`^${SESSION_COOKIE}=`));
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);

      const me = await client.get('/api/v1/auth/me').expect(200);
      expect(me.body).toEqual(res.body);

      const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.phoneVerifiedAt).toBeInstanceOf(Date);
    });

    it('conserve les accents des noms', async () => {
      const { res } = await signUp(agent(), phone, { firstName: 'Aïcha', lastName: 'Houénou' });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ firstName: 'Aïcha', lastName: 'Houénou' });
      const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
      expect(user.firstName).toBe('Aïcha');
    });

    it('accepte un numéro saisi au format local', async () => {
      await http()
        .post('/api/v1/auth/signup/request-code')
        .send({ phone: '01 97 00 00 00' })
        .expect(202);
      expect(sms.sent[0]?.to).toBe(phone);
    });

    it('répond de la même façon quand le numéro a déjà un compte, sans envoyer de code', async () => {
      await signUp();
      sms.clear();
      await prisma.$executeRaw`DELETE FROM "otp_challenges"`;
      await app.get<Redis>(REDIS).flushdb();

      const res = await http().post('/api/v1/auth/signup/request-code').send({ phone }).expect(202);
      expect(res.body).toEqual({ message: CODE_SENT_MESSAGE });
      expect(sms.sent).toHaveLength(1);
      expect(sms.sent[0]?.message).toContain('un compte existe déjà');
      expect(sms.sent[0]?.message).not.toMatch(/\b\d{6}\b/);
    });

    it('refuse un code invalide', async () => {
      await http().post('/api/v1/auth/signup/request-code').send({ phone }).expect(202);
      const res = await http()
        .post('/api/v1/auth/signup')
        .send({ phone, code: '000000', password, ...profile });
      expect(res.status).toBe(400);
      expect(await prisma.user.count()).toBe(0);
    });

    it('liste les champs invalides', async () => {
      const res = await http()
        .post('/api/v1/auth/signup')
        .send({ phone: '123', code: 'abc', password: 'court', firstName: '' })
        .expect(400);
      expect(errorResponseSchema.safeParse(res.body).success).toBe(true);
      expect(res.body.message).toEqual(
        expect.arrayContaining([
          'phone: numéro de mobile invalide',
          'code: le code contient 6 chiffres',
          'password: 8 caractères minimum',
        ]),
      );
    });

    it('refuse une adresse e-mail déjà utilisée', async () => {
      await signUp(agent(), phone, { email: 'partage@example.com' });
      const { res } = await signUp(agent(), '+2290197000001', { email: 'partage@example.com' });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Cette adresse e-mail est déjà utilisée.');
    });
  });

  describe('connexion', () => {
    beforeEach(async () => {
      await signUp();
    });

    it('ouvre une session avec le bon mot de passe', async () => {
      const client = agent();
      const res = await client.post('/api/v1/auth/login').send({ phone, password }).expect(200);
      expect(res.body).toMatchObject({ phone, roles: ['RENTER'] });
      await client.get('/api/v1/auth/me').expect(200);
    });

    it('renvoie le même message pour un mauvais mot de passe et un numéro inconnu', async () => {
      const wrongPassword = await http()
        .post('/api/v1/auth/login')
        .send({ phone, password: 'MauvaisMotDePasse' })
        .expect(401);
      const unknownPhone = await http()
        .post('/api/v1/auth/login')
        .send({ phone: '+2290197009999', password })
        .expect(401);
      expect(wrongPassword.body).toEqual(unknownPhone.body);
      expect(wrongPassword.body.message).toBe('Numéro ou mot de passe incorrect.');
    });

    it('bloque après 5 échecs, même avec le bon mot de passe ensuite', async () => {
      for (let i = 0; i < 5; i++) {
        await http().post('/api/v1/auth/login').send({ phone, password: 'Mauvais!' }).expect(401);
      }
      const res = await http().post('/api/v1/auth/login').send({ phone, password }).expect(429);
      expect(res.body.message).toMatch(/Trop de tentatives de connexion/);
    });

    it('refuse la connexion à un compte suspendu', async () => {
      await prisma.user.update({ where: { phone }, data: { status: 'SUSPENDED' } });
      await http().post('/api/v1/auth/login').send({ phone, password }).expect(403);
    });

    it("enregistre l'adresse IP du visiteur transmise par l'intermédiaire de confiance", async () => {
      await http()
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', '41.85.160.12')
        .send({ phone, password: 'Mauvais!' })
        .expect(401);
      const event = await prisma.auditEvent.findFirstOrThrow({
        where: { action: 'auth.login.failed' },
      });
      expect(event.ipAddress).toBe('41.85.160.12');
    });

    it("trace les connexions réussies et échouées dans le journal d'audit", async () => {
      await http().post('/api/v1/auth/login').send({ phone, password: 'Mauvais!' }).expect(401);
      await http().post('/api/v1/auth/login').send({ phone, password }).expect(200);
      const actions = (await prisma.auditEvent.findMany({ orderBy: { createdAt: 'asc' } })).map(
        (event) => event.action,
      );
      expect(actions).toEqual(
        expect.arrayContaining(['auth.signup', 'auth.login.failed', 'auth.login']),
      );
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
      const { client, res } = await signUp();
      const cookie = res.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
      await client.post('/api/v1/auth/logout').expect(204);
      await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
    });

    it("invalide les sessions d'un compte suspendu", async () => {
      const { client } = await signUp();
      await prisma.user.update({ where: { phone }, data: { status: 'SUSPENDED' } });
      await client.get('/api/v1/auth/me').expect(401);
    });
  });

  describe('mot de passe oublié', () => {
    it('réinitialise le mot de passe et révoque toutes les sessions', async () => {
      const { client } = await signUp();
      sms.clear();
      await http().post('/api/v1/auth/password/request-code').send({ phone }).expect(202);
      const code = sms.lastCodeFor(phone);

      await http()
        .post('/api/v1/auth/password/reset')
        .send({ phone, code, password: 'NouveauSecret2027' })
        .expect(204);

      await client.get('/api/v1/auth/me').expect(401);
      await http().post('/api/v1/auth/login').send({ phone, password }).expect(401);
      await http()
        .post('/api/v1/auth/login')
        .send({ phone, password: 'NouveauSecret2027' })
        .expect(200);
    });

    it('répond de la même façon pour un numéro sans compte, sans envoyer de SMS', async () => {
      const res = await http()
        .post('/api/v1/auth/password/request-code')
        .send({ phone: '+2290197009999' })
        .expect(202);
      expect(res.body).toEqual({ message: CODE_SENT_MESSAGE });
      expect(sms.sent).toHaveLength(0);
    });

    it("refuse un code d'inscription pour réinitialiser le mot de passe", async () => {
      await signUp();
      await prisma.$executeRaw`DELETE FROM "otp_challenges"`;
      await app.get<Redis>(REDIS).flushdb();
      sms.clear();
      await http().post('/api/v1/auth/signup/request-code').send({ phone: '+2290197000001' });
      const code = sms.lastCodeFor('+2290197000001');
      await http()
        .post('/api/v1/auth/password/reset')
        .send({ phone, code, password: 'NouveauSecret2027' })
        .expect(400);
    });
  });
});
