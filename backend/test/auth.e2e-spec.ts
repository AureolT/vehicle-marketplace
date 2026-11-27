import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { CODE_SENT_MESSAGE } from '../src/auth/auth.service.js';
import { errorResponseSchema } from '../src/common/http/error-response.schema.js';
import { configureApp } from '../src/configure-app.js';
import { OtpService } from '../src/otp/otp.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { resetState } from './support/reset.js';

const phone = '+2290197000000';
const email = 'rodrigue@example.com';
const password = 'MonVoyage2026!';
const profile = { firstName: 'Rodrigue', lastName: 'Houngbo' };

describe('Authentification (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const sms = new FakeSmsSender();

  const http = () => request(app.getHttpServer());
  const agent = () => request.agent(app.getHttpServer());

  async function signUp(client = agent(), extra: Record<string, string> = {}) {
    const res = await client
      .post('/api/v1/auth/signup')
      .send({ ...profile, email, phone, password, ...extra });
    return { client, res };
  }

  const login = (identifier: string, secret = password) =>
    http().post('/api/v1/auth/login').send({ identifier, password: secret });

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
      const { client, res } = await signUp(agent(), {
        email: ' Rodrigue@Example.COM ',
        phone: '01 97 00 00 00',
      });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        phone,
        phoneVerified: false,
        email,
        emailVerified: false,
        ...profile,
        roles: ['RENTER'],
        hasPassword: true,
      });

      const cookie = res.headers['set-cookie']?.[0] ?? '';
      expect(cookie).toMatch(new RegExp(`^${SESSION_COOKIE}=`));
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);

      const me = await client.get('/api/v1/auth/me').expect(200);
      expect(me.body).toEqual(res.body);

      const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user.phoneVerifiedAt).toBeNull();
    });

    it("n'envoie aucun SMS à l'inscription", async () => {
      await signUp();
      expect(sms.sent).toHaveLength(0);
    });

    it('conserve les accents des noms', async () => {
      const { res } = await signUp(agent(), { firstName: 'Aïcha', lastName: 'Houénou' });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ firstName: 'Aïcha', lastName: 'Houénou' });
    });

    it('liste les champs invalides ou manquants', async () => {
      const res = await http()
        .post('/api/v1/auth/signup')
        .send({ phone: '123', email: 'pas-une-adresse', password: 'court', firstName: '' })
        .expect(400);
      expect(errorResponseSchema.safeParse(res.body).success).toBe(true);
      expect(res.body.message).toEqual(
        expect.arrayContaining([
          'phone: numéro de mobile invalide',
          'email: adresse e-mail invalide',
          'password: 8 caractères minimum',
          'firstName: obligatoire',
        ]),
      );
    });

    it('refuse un téléphone contenant une lettre ou un symbole', async () => {
      for (const phone of ['01 97 00 00 0a', '01-97-00-00-00']) {
        const res = await signUp(agent(), { phone });
        expect(res.res.status).toBe(400);
        expect(res.res.body.message).toEqual([
          'phone: le numéro ne doit contenir que des chiffres',
        ]);
      }
    });

    it('n’attribue aucun rôle envoyé dans la requête', async () => {
      const { res } = await signUp(agent(), { roles: 'ADMIN', role: 'ADMIN' } as Record<
        string,
        string
      >);
      expect(res.status).toBe(201);
      expect(res.body.roles).toEqual(['RENTER']);
    });

    it("exige l'adresse e-mail", async () => {
      const res = await http()
        .post('/api/v1/auth/signup')
        .send({ ...profile, phone, password })
        .expect(400);
      expect(res.body.message).toEqual([expect.stringMatching(/^email: /)]);
    });

    it('refuse un numéro déjà utilisé', async () => {
      await signUp();
      const { res } = await signUp(agent(), { email: 'autre@example.com' });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Un compte existe déjà avec ce numéro.');
    });

    it('refuse une adresse e-mail déjà utilisée', async () => {
      await signUp();
      const { res } = await signUp(agent(), {
        phone: '+2290197000001',
        email: 'RODRIGUE@example.com',
      });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Cette adresse e-mail est déjà utilisée.');
    });

    it('limite le nombre d’inscriptions par adresse IP', async () => {
      for (let i = 0; i < 10; i++) {
        await http()
          .post('/api/v1/auth/signup')
          .set('X-Forwarded-For', '41.85.160.12')
          .send({ ...profile, password, email: `c${i}@example.com`, phone: `+22901970000${i}0` })
          .expect(201);
      }
      const res = await http()
        .post('/api/v1/auth/signup')
        .set('X-Forwarded-For', '41.85.160.12')
        .send({ ...profile, password, email: 'c10@example.com', phone: '+2290197000099' })
        .expect(429);
      expect(res.body.message).toMatch(/Trop d'inscriptions/);
    });
  });

  describe('connexion', () => {
    beforeEach(async () => {
      await signUp();
    });

    it('ouvre une session avec le numéro et le bon mot de passe', async () => {
      const client = agent();
      const res = await client
        .post('/api/v1/auth/login')
        .send({ identifier: '01 97 00 00 00', password })
        .expect(200);
      expect(res.body).toMatchObject({ phone, roles: ['RENTER'] });
      await client.get('/api/v1/auth/me').expect(200);
    });

    it("ouvre une session avec l'adresse e-mail, quelle que soit la casse", async () => {
      const res = await login(' Rodrigue@EXAMPLE.com ').expect(200);
      expect(res.body).toMatchObject({ email });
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
      const notPhone = await login('123').expect(400);
      expect(notPhone.body.message).toEqual(['identifier: numéro de mobile invalide']);
      const notEmail = await login('rodrigue@').expect(400);
      expect(notEmail.body.message).toEqual(['identifier: adresse e-mail invalide']);
    });

    it('bloque après 5 échecs, même avec le bon mot de passe ensuite', async () => {
      for (let i = 0; i < 5; i++) await login(email, 'Mauvais!').expect(401);
      const res = await login(email).expect(429);
      expect(res.body.message).toMatch(/Trop de tentatives de connexion/);
    });

    it('refuse la connexion à un compte suspendu', async () => {
      await prisma.user.update({ where: { phone }, data: { status: 'SUSPENDED' } });
      await login(phone).expect(403);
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
      expect(event.ipAddress).toBe('41.85.160.12');
      expect(event).toMatchObject({ targetType: 'phone', targetId: phone });
    });

    it("trace les connexions réussies et échouées dans le journal d'audit", async () => {
      await login(phone, 'Mauvais!').expect(401);
      await login(phone).expect(200);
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
    it('réinitialise le mot de passe, révoque les sessions et vérifie le numéro', async () => {
      const { client } = await signUp();
      await http().post('/api/v1/auth/password/request-code').send({ phone }).expect(202);
      const code = sms.lastCodeFor(phone);

      await http()
        .post('/api/v1/auth/password/reset')
        .send({ phone, code, password: 'NouveauSecret2027' })
        .expect(204);

      await client.get('/api/v1/auth/me').expect(401);
      await login(phone).expect(401);
      const res = await login(email, 'NouveauSecret2027').expect(200);
      expect(res.body.phoneVerified).toBe(true);
    });

    it('débloque la connexion par e-mail après réinitialisation', async () => {
      await signUp();
      for (let i = 0; i < 5; i++) await login(email, 'Mauvais!').expect(401);
      await http().post('/api/v1/auth/password/request-code').send({ phone }).expect(202);
      await http()
        .post('/api/v1/auth/password/reset')
        .send({ phone, code: sms.lastCodeFor(phone), password: 'NouveauSecret2027' })
        .expect(204);
      await login(email, 'NouveauSecret2027').expect(200);
    });

    it('répond de la même façon pour un numéro sans compte, sans envoyer de SMS', async () => {
      const res = await http()
        .post('/api/v1/auth/password/request-code')
        .send({ phone: '+2290197009999' })
        .expect(202);
      expect(res.body).toEqual({ message: CODE_SENT_MESSAGE });
      expect(sms.sent).toHaveLength(0);
    });

    it('refuse un code de vérification du numéro pour réinitialiser le mot de passe', async () => {
      await signUp();
      await app.get(OtpService).request({ phone, purpose: 'PHONE_VERIFICATION' });
      await http()
        .post('/api/v1/auth/password/reset')
        .send({ phone, code: sms.lastCodeFor(phone), password: 'NouveauSecret2027' })
        .expect(400);
    });
  });
});
