import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import {
  GOOGLE_PENDING_COOKIE,
  OAUTH_STATE_COOKIE,
} from '../src/auth/google/google-auth.controller.js';
import { GoogleIdentityProvider } from '../src/auth/google/google-identity.provider.js';
import { errorResponseSchema } from '../src/common/http/error-response.schema.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { FakeGoogleProvider, VALID_GOOGLE_CODE } from './support/fake-google.provider.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const phone = '+2290197000000';

function cookieValue(setCookie: string[] | string | undefined, name: string): string | undefined {
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const found = cookies.find((cookie) => cookie.startsWith(`${name}=`));
  return found?.split(';')[0]?.slice(name.length + 1) || undefined;
}

describe('Connexion avec Google (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const google = new FakeGoogleProvider();

  const agent = () => request.agent(app.getHttpServer());

  async function returnFromGoogle(client: TestAgent, code = VALID_GOOGLE_CODE, query = '') {
    const start = await client.get(`/api/v1/auth/google${query}`).expect(302);
    const state = cookieValue(start.headers['set-cookie'], OAUTH_STATE_COOKIE);
    return client.get(`/api/v1/auth/google/callback?code=${code}&state=${state}`).expect(302);
  }

  function completeWithPhone(client: TestAgent, extra: Record<string, string> = {}) {
    return client.post('/api/v1/auth/google/complete').send({ phone, ...extra });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleIdentityProvider)
      .useValue(google)
      .compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetState(app);
    google.enabled = true;
    google.profile = {
      subject: 'google-sub-123',
      email: 'aicha@gmail.com',
      emailVerified: true,
      firstName: 'Aïcha',
      lastName: 'Dossou',
    };
  });

  afterAll(async () => {
    await app.close();
  });

  it('redirige vers Google en liant le state au navigateur', async () => {
    const res = await agent().get('/api/v1/auth/google').expect(302);
    expect(res.headers.location).toMatch(/^https:\/\/accounts\.google\.com\//);
    const state = cookieValue(res.headers['set-cookie'], OAUTH_STATE_COOKIE);
    expect(res.headers.location).toContain(`state=${state}`);
    expect(res.headers['set-cookie']?.[0]).toMatch(/HttpOnly/i);
  });

  it('crée un compte avec l’adresse vérifiée par Google et le numéro saisi', async () => {
    const client = agent();
    const callback = await returnFromGoogle(client);
    expect(callback.headers.location).toBe('http://localhost:3000/inscription/google');
    expect(cookieValue(callback.headers['set-cookie'], GOOGLE_PENDING_COOKIE)).toBeTruthy();

    const pending = await client.get('/api/v1/auth/google/pending').expect(200);
    expect(pending.body).toEqual({
      firstName: 'Aïcha',
      lastName: 'Dossou',
      email: 'aicha@gmail.com',
    });

    const res = await completeWithPhone(client, { phone: '01 97 00 00 00' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      phone,
      phoneVerified: false,
      firstName: 'Aïcha',
      email: 'aicha@gmail.com',
      emailVerified: true,
      roles: ['RENTER'],
      hasPassword: false,
    });
    await client.get('/api/v1/auth/me').expect(200);

    const user = await prisma.user.findUniqueOrThrow({
      where: { phone },
      include: { identities: true },
    });
    expect(user.passwordHash).toBeNull();
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
    expect(user.identities).toEqual([
      expect.objectContaining({ provider: 'GOOGLE', subject: 'google-sub-123' }),
    ]);
  });

  it('connecte directement un compte Google déjà lié', async () => {
    const first = agent();
    await returnFromGoogle(first);
    await completeWithPhone(first);

    const second = agent();
    const callback = await returnFromGoogle(second);
    expect(callback.headers.location).toBe(
      'http://localhost:3000/compte?notification=connexion-google',
    );
    expect(cookieValue(callback.headers['set-cookie'], SESSION_COOKIE)).toBeTruthy();
    await second.get('/api/v1/auth/me').expect(200);
  });

  it('renvoie vers la connexion quand l’adresse Google appartient déjà à un compte', async () => {
    await createUser(app, { phone: '+2290197000001', email: 'aicha@gmail.com' });
    const client = agent();
    const res = await returnFromGoogle(client);
    expect(res.headers.location).toBe('http://localhost:3000/connexion?erreur=email-existant');
    expect(cookieValue(res.headers['set-cookie'], GOOGLE_PENDING_COOKIE)).toBeUndefined();
    expect(await prisma.authIdentity.count()).toBe(0);
  });

  it('refuse une adresse que Google n’a pas vérifiée', async () => {
    google.profile = { ...google.profile, emailVerified: false };
    const res = await returnFromGoogle(agent());
    expect(res.headers.location).toBe('http://localhost:3000/connexion?erreur=email-non-verifie');
  });

  it('refuse un numéro déjà utilisé, sans rattacher Google au compte', async () => {
    await createUser(app, { phone });
    const client = agent();
    await returnFromGoogle(client);
    const res = await completeWithPhone(client).expect(409);
    expect(res.body.message).toMatch(/Un compte existe déjà avec ce numéro/);
    expect(await prisma.authIdentity.count()).toBe(0);

    const retry = await completeWithPhone(client, { phone: '+2290197000002' }).expect(201);
    expect(retry.body).toMatchObject({ phone: '+2290197000002' });
  });

  it('revient sur la page demandée, mais jamais vers un autre site', async () => {
    const first = agent();
    await returnFromGoogle(first);
    await first.post('/api/v1/auth/google/complete').send({ phone }).expect(201);

    const back = await returnFromGoogle(agent(), VALID_GOOGLE_CODE, '?suite=%2Fcompte%2Fagences');
    expect(back.headers.location).toBe(
      'http://localhost:3000/compte/agences?notification=connexion-google',
    );
    for (const unsafe of ['//pirate.example', 'https://pirate.example', '/\\pirate.example']) {
      const res = await returnFromGoogle(
        agent(),
        VALID_GOOGLE_CODE,
        `?suite=${encodeURIComponent(unsafe)}`,
      );
      expect(res.headers.location).toBe(
        'http://localhost:3000/compte?notification=connexion-google',
      );
    }
  });

  it('refuse un state qui ne correspond pas au navigateur', async () => {
    const client = agent();
    await client.get('/api/v1/auth/google').expect(302);
    const res = await client
      .get(`/api/v1/auth/google/callback?code=${VALID_GOOGLE_CODE}&state=state-forge`)
      .expect(302);
    expect(res.headers.location).toBe('http://localhost:3000/connexion?erreur=google');
    expect(cookieValue(res.headers['set-cookie'], SESSION_COOKIE)).toBeUndefined();
  });

  it('refuse de rejouer une réponse de Google', async () => {
    const client = agent();
    const start = await client.get('/api/v1/auth/google').expect(302);
    const state = cookieValue(start.headers['set-cookie'], OAUTH_STATE_COOKIE);
    const url = `/api/v1/auth/google/callback?code=${VALID_GOOGLE_CODE}&state=${state}`;
    await client.get(url).expect(302);
    const replay = await request(app.getHttpServer())
      .get(url)
      .set('Cookie', `${OAUTH_STATE_COOKIE}=${state}`)
      .expect(302);
    expect(replay.headers.location).toBe('http://localhost:3000/connexion?erreur=google');
  });

  it('refuse un code Google invalide', async () => {
    const res = await returnFromGoogle(agent(), 'code-invalide');
    expect(res.headers.location).toBe('http://localhost:3000/connexion?erreur=google');
  });

  it('exige une connexion Google en attente pour finaliser', async () => {
    const res = await completeWithPhone(agent()).expect(400);
    expect(errorResponseSchema.safeParse(res.body).success).toBe(true);
    expect(await prisma.user.count()).toBe(0);
  });

  it('demande le nom quand Google ne le fournit pas', async () => {
    google.profile = { ...google.profile, firstName: null, lastName: null };
    const client = agent();
    await returnFromGoogle(client);

    const missing = await completeWithPhone(client);
    expect(missing.status).toBe(400);
    expect(missing.body.message).toBe('Le prénom et le nom sont obligatoires.');

    const res = await completeWithPhone(client, { firstName: 'Koffi', lastName: 'Agossou' }).expect(
      201,
    );
    expect(res.body).toMatchObject({ firstName: 'Koffi', lastName: 'Agossou' });
  });

  it('refuse la connexion Google à un compte suspendu', async () => {
    const first = agent();
    await returnFromGoogle(first);
    await completeWithPhone(first);
    await prisma.user.update({ where: { phone }, data: { status: 'SUSPENDED' } });

    const res = await returnFromGoogle(agent());
    expect(res.headers.location).toBe('http://localhost:3000/connexion?erreur=compte-suspendu');
  });

  it('répond 404 quand la connexion Google n’est pas configurée', async () => {
    google.enabled = false;
    const res = await agent().get('/api/v1/auth/google').expect(404);
    expect(res.body.message).toBe('Connexion Google indisponible.');
  });
});
