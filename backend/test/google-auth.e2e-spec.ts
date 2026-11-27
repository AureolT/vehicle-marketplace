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
import { PasswordService } from '../src/auth/password.service.js';
import { errorResponseSchema } from '../src/common/http/error-response.schema.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { FakeGoogleProvider, VALID_GOOGLE_CODE } from './support/fake-google.provider.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const googleEmail = 'aicha@gmail.com';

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

  const complete = (client: TestAgent, names: Record<string, string>) =>
    client.post('/api/v1/auth/google/complete').send(names);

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
      email: googleEmail,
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

  it('crée directement le compte, sans numéro, avec l’adresse vérifiée par Google', async () => {
    const client = agent();
    const callback = await returnFromGoogle(client);
    expect(callback.headers.location).toBe(
      'http://localhost:3000/compte/bienvenue?notification=bienvenue-google',
    );
    expect(cookieValue(callback.headers['set-cookie'], SESSION_COOKIE)).toBeTruthy();

    const me = await client.get('/api/v1/auth/me').expect(200);
    expect(me.body).toMatchObject({
      email: googleEmail,
      emailVerified: true,
      phone: null,
      phoneVerified: false,
      firstName: 'Aïcha',
      roles: ['RENTER'],
      hasPassword: false,
    });
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: googleEmail },
      include: { identities: true },
    });
    expect(user.identities).toEqual([
      expect.objectContaining({ provider: 'GOOGLE', subject: 'google-sub-123' }),
    ]);
  });

  it('connecte directement un compte Google déjà lié', async () => {
    await returnFromGoogle(agent());
    const second = agent();
    const callback = await returnFromGoogle(second);
    expect(callback.headers.location).toBe(
      'http://localhost:3000/compte?notification=connexion-google',
    );
    await second.get('/api/v1/auth/me').expect(200);
  });

  it('confirme l’adresse d’un compte lié quand Google atteste la même adresse', async () => {
    await returnFromGoogle(agent());
    await prisma.user.update({ where: { email: googleEmail }, data: { emailVerifiedAt: null } });
    const client = agent();
    const callback = await returnFromGoogle(client);
    expect(callback.headers.location).toBe(
      'http://localhost:3000/compte?notification=connexion-google',
    );
    const me = await client.get('/api/v1/auth/me').expect(200);
    expect(me.body.emailVerified).toBe(true);
  });

  it('renvoie vers la connexion si le compte lié a une autre adresse, non confirmée', async () => {
    await returnFromGoogle(agent());
    await prisma.user.update({
      where: { email: googleEmail },
      data: { email: 'autre@example.com', emailVerifiedAt: null },
    });
    const res = await returnFromGoogle(agent());
    expect(res.headers.location).toBe('http://localhost:3000/connexion?erreur=email-non-confirme');
    expect(cookieValue(res.headers['set-cookie'], SESSION_COOKIE)).toBeUndefined();
  });

  it('demande le prénom et le nom quand Google ne les fournit pas', async () => {
    google.profile = { ...google.profile, firstName: null, lastName: null };
    const client = agent();
    const callback = await returnFromGoogle(client);
    expect(callback.headers.location).toBe('http://localhost:3000/inscription/google');
    expect(cookieValue(callback.headers['set-cookie'], GOOGLE_PENDING_COOKIE)).toBeTruthy();

    const pending = await client.get('/api/v1/auth/google/pending').expect(200);
    expect(pending.body).toEqual({ firstName: null, lastName: null, email: googleEmail });

    const missing = await complete(client, {}).expect(400);
    expect(missing.body.message).toEqual(
      expect.arrayContaining([expect.stringMatching(/^firstName: /)]),
    );
    const res = await complete(client, { firstName: 'Koffi', lastName: 'Agossou' }).expect(201);
    expect(res.body).toMatchObject({ firstName: 'Koffi', lastName: 'Agossou', phone: null });
    await client.get('/api/v1/auth/me').expect(200);
  });

  it('renvoie vers la connexion quand l’adresse Google appartient à un compte actif', async () => {
    await createUser(app, { email: googleEmail });
    const res = await returnFromGoogle(agent());
    expect(res.headers.location).toBe('http://localhost:3000/connexion?erreur=email-existant');
    expect(await prisma.authIdentity.count()).toBe(0);
  });

  it('reprend une inscription par e-mail jamais confirmée, en effaçant son mot de passe', async () => {
    await prisma.user.create({
      data: {
        email: googleEmail,
        firstName: 'Inconnu',
        lastName: 'Inconnu',
        passwordHash: await app.get(PasswordService).hash('MotDePasseDuSquatteur'),
        roles: { create: { role: 'RENTER' } },
      },
    });
    const client = agent();
    await returnFromGoogle(client);
    const me = await client.get('/api/v1/auth/me').expect(200);
    expect(me.body).toMatchObject({ firstName: 'Aïcha', emailVerified: true, hasPassword: false });
    expect(await prisma.user.count()).toBe(1);
  });

  it('refuse une adresse que Google n’a pas vérifiée', async () => {
    google.profile = { ...google.profile, emailVerified: false };
    const res = await returnFromGoogle(agent());
    expect(res.headers.location).toBe('http://localhost:3000/connexion?erreur=email-non-verifie');
  });

  it('revient sur la page demandée, mais jamais vers un autre site', async () => {
    await returnFromGoogle(agent());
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
    const res = await complete(agent(), { firstName: 'Koffi', lastName: 'Agossou' }).expect(400);
    expect(errorResponseSchema.safeParse(res.body).success).toBe(true);
    expect(await prisma.user.count()).toBe(0);
  });

  it('refuse la connexion Google à un compte suspendu', async () => {
    await returnFromGoogle(agent());
    await prisma.user.update({ where: { email: googleEmail }, data: { status: 'SUSPENDED' } });
    const res = await returnFromGoogle(agent());
    expect(res.headers.location).toBe('http://localhost:3000/connexion?erreur=compte-suspendu');
  });

  it('répond 404 quand la connexion Google n’est pas configurée', async () => {
    google.enabled = false;
    const res = await agent().get('/api/v1/auth/google').expect(404);
    expect(res.body.message).toBe('Connexion Google indisponible.');
  });
});
