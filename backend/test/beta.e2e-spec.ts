import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type TestAgent from 'supertest/lib/agent.js';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { SESSION_COOKIE } from '../src/auth/auth.constants.js';
import { OAUTH_STATE_COOKIE } from '../src/auth/google/google-auth.controller.js';
import { GoogleIdentityProvider } from '../src/auth/google/google-identity.provider.js';
import { BETA_POLICY, BetaService } from '../src/beta/beta.service.js';
import { configureApp } from '../src/configure-app.js';
import { EmailSender } from '../src/email/email-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { FakeEmailSender } from './support/fake-email.sender.js';
import { FakeGoogleProvider, VALID_GOOGLE_CODE } from './support/fake-google.provider.js';
import { clearRateLimits, resetState } from './support/reset.js';
import { createUser, openSession } from './support/users.js';

const email = 'rodrigue@example.com';
const profile = { firstName: 'Rodrigue', lastName: 'Houngbo', password: 'MonVoyage2026!' };
const inAMonth = () => new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();

function cookieValue(setCookie: string[] | string | undefined, name: string): string | undefined {
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const found = cookies.find((cookie) => cookie.startsWith(`${name}=`));
  return found?.split(';')[0]?.slice(name.length + 1) || undefined;
}

describe('Bêta fermée (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let beta: BetaService;
  let adminCookie: string;
  const mail = new FakeEmailSender();
  const google = new FakeGoogleProvider();

  const http = () => request(app.getHttpServer());
  const agent = () => request.agent(app.getHttpServer());

  const signUp = (extra: Record<string, unknown> = {}) =>
    http()
      .post('/api/v1/auth/signup')
      .send({ ...profile, email, ...extra });

  async function createCode(body: Record<string, unknown> = {}) {
    const res = await http()
      .post('/api/v1/admin/invitations')
      .set('Cookie', adminCookie)
      .send({ label: 'Agence Akwaba', maxUses: 2, expiresAt: inAMonth(), ...body })
      .expect(201);
    return res.body as { id: string; code: string; hint: string };
  }

  async function returnFromGoogle(client: TestAgent, query = '') {
    const start = await client.get(`/api/v1/auth/google${query}`).expect(302);
    const state = cookieValue(start.headers['set-cookie'], OAUTH_STATE_COOKIE);
    return client
      .get(`/api/v1/auth/google/callback?code=${VALID_GOOGLE_CODE}&state=${state}`)
      .expect(302);
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailSender)
      .useValue(mail)
      .overrideProvider(GoogleIdentityProvider)
      .useValue(google)
      .compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
    beta = app.get(BetaService);
  });

  beforeEach(async () => {
    await resetState(app);
    mail.clear();
    beta.inviteOnly = true;
    google.enabled = true;
    google.profile = {
      subject: 'google-sub-123',
      email: 'aicha@gmail.com',
      emailVerified: true,
      firstName: 'Aïcha',
      lastName: 'Dossou',
    };
    const admin = await createUser(app, { roles: ['RENTER', 'ADMIN'] });
    adminCookie = await openSession(app, admin.user.id);
  });

  afterAll(async () => {
    beta.inviteOnly = false;
    await app.close();
  });

  it('dit publiquement si la bêta est fermée', async () => {
    const res = await http().get('/api/v1/beta').expect(200);
    expect(res.body).toEqual({ inviteOnly: true, contactEmail: null });
  });

  it('réserve la gestion des codes à l’administration et ne montre le code qu’une fois', async () => {
    const renter = await createUser(app);
    const renterCookie = await openSession(app, renter.user.id);
    await http().get('/api/v1/admin/invitations').set('Cookie', renterCookie).expect(403);
    await http()
      .post('/api/v1/admin/invitations')
      .set('Cookie', renterCookie)
      .send({ label: 'x', maxUses: 1, expiresAt: inAMonth() })
      .expect(403);

    const created = await createCode();
    expect(created.code).toMatch(/^DHN-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(created.hint).toBe(created.code.slice(-4));
    expect(created).toMatchObject({ maxUses: 2, usedCount: 0, status: 'ACTIVE' });

    const list = await http()
      .get('/api/v1/admin/invitations')
      .set('Cookie', adminCookie)
      .expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).not.toHaveProperty('code');
    const stored = await prisma.invitationCode.findUniqueOrThrow({ where: { id: created.id } });
    expect(stored.codeHash).not.toContain(created.code.slice(4, 8));

    const audit = await prisma.auditEvent.findFirstOrThrow({
      where: { action: 'admin.invitation.created' },
    });
    expect(JSON.stringify(audit.metadata)).not.toContain(created.code);

    await http()
      .post('/api/v1/admin/invitations')
      .set('Cookie', adminCookie)
      .send({ label: 'Passé', maxUses: 1, expiresAt: new Date(Date.now() - 1000).toISOString() })
      .expect(400);
  });

  it('demande un code pour s’inscrire par e-mail et refuse un code inconnu', async () => {
    const required = await signUp().expect(400);
    expect(required.body).toMatchObject({ code: 'INVITATION_REQUIRED' });
    const invalid = await signUp({ invitationCode: 'DHN-0000-0000' }).expect(400);
    expect(invalid.body).toMatchObject({ code: 'INVITATION_INVALID' });
    expect(await prisma.user.count({ where: { email } })).toBe(0);
    expect(mail.sent).toHaveLength(0);
  });

  it('crée le compte avec un code valable, même saisi approximativement', async () => {
    const { id, code } = await createCode();
    await signUp({ invitationCode: ` ${code.toLowerCase().replace(/-/g, ' ')} ` }).expect(202);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.invitationCodeId).toBe(id);

    const detail = await http()
      .get(`/api/v1/admin/invitations/${id}`)
      .set('Cookie', adminCookie)
      .expect(200);
    expect(detail.body).toMatchObject({
      usedCount: 1,
      status: 'ACTIVE',
      accounts: [{ id: user.id, email, firstName: 'Rodrigue' }],
    });
    const audit = await prisma.auditEvent.findFirstOrThrow({ where: { action: 'auth.signup' } });
    expect(audit.metadata).toEqual({ admission: 'code', invitationLabel: 'Agence Akwaba' });

    // Reprendre l'inscription non confirmée ne demande pas de nouveau code (délai entre deux envois
    // de code levé).
    await clearRateLimits(app);
    await signUp().expect(202);
    expect((await prisma.invitationCode.findUniqueOrThrow({ where: { id } })).usedCount).toBe(1);
  });

  it('ne laisse prendre la dernière utilisation qu’une fois, même en même temps', async () => {
    const { id, code } = await createCode({ maxUses: 1 });
    const results = await Promise.all(
      ['a', 'b', 'c'].map((name) => signUp({ email: `${name}@example.com`, invitationCode: code })),
    );
    expect(results.map((res) => res.status).sort((a, b) => a - b)).toEqual([202, 400, 400]);
    const invitation = await prisma.invitationCode.findUniqueOrThrow({ where: { id } });
    expect(invitation.usedCount).toBe(1);
    expect(await prisma.user.count({ where: { invitationCodeId: id } })).toBe(1);

    const list = await http()
      .get('/api/v1/admin/invitations')
      .set('Cookie', adminCookie)
      .expect(200);
    expect(list.body[0].status).toBe('USED_UP');
  });

  it('refuse un code désactivé ou expiré', async () => {
    const disabled = await createCode();
    const res = await http()
      .post(`/api/v1/admin/invitations/${disabled.id}/disable`)
      .set('Cookie', adminCookie)
      .expect(200);
    expect(res.body.status).toBe('DISABLED');
    await signUp({ invitationCode: disabled.code }).expect(400);

    const expired = await createCode();
    await prisma.invitationCode.update({
      where: { id: expired.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await signUp({ invitationCode: expired.code }).expect(400);
    expect(await prisma.auditEvent.count({ where: { action: 'admin.invitation.disabled' } })).toBe(
      1,
    );
  });

  it('dispense de code un numéro invité par une agence', async () => {
    const owner = await createUser(app, { phone: '+2290196000001' });
    const agency = await prisma.agency.create({
      data: {
        name: 'Cotonou Auto Location',
        phone: '+2290196000001',
        city: 'Cotonou',
        status: 'VERIFIED',
        createdById: owner.user.id,
        members: { create: [{ userId: owner.user.id, role: 'OWNER' }] },
      },
    });
    const invitation = await prisma.agencyInvitation.create({
      data: {
        agencyId: agency.id,
        phone: '+2290197000000',
        role: 'DRIVER',
        invitedById: owner.user.id,
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
      },
    });

    await signUp({ invitationPhone: '01 96 00 00 99' }).expect(400);
    await signUp({ invitationPhone: '01 97 00 00 00' }).expect(202);
    const audit = await prisma.auditEvent.findFirstOrThrow({ where: { action: 'auth.signup' } });
    expect(audit.metadata).toEqual({ admission: 'agency' });

    await prisma.agencyInvitation.update({
      where: { id: invitation.id },
      data: { revokedAt: new Date() },
    });
    await signUp({ email: 'autre@example.com', invitationPhone: '+2290197000000' }).expect(400);
  });

  it('bloque une connexion après trop de codes refusés', async () => {
    // Par Google, pour ne pas buter d'abord sur le quota d'inscriptions par connexion.
    for (let attempt = 0; attempt < BETA_POLICY.maxFailuresPerIpPerHour; attempt++) {
      const res = await returnFromGoogle(agent(), '?invitation=DHN-0000-0000');
      expect(res.headers.location).toContain('erreur=invitation-invalide');
    }
    const blocked = await returnFromGoogle(agent(), '?invitation=DHN-0000-0000');
    expect(blocked.headers.location).toContain('erreur=trop-de-tentatives');
    const { code } = await createCode();
    const res = await signUp({ invitationCode: code }).expect(429);
    expect(res.body).toMatchObject({ code: 'INVITATION_INVALID' });
  });

  it('crée un compte Google avec un code passé au départ', async () => {
    const { id, code } = await createCode();
    const client = agent();
    const callback = await returnFromGoogle(client, `?invitation=${code}`);
    expect(callback.headers.location).toBe(
      'http://localhost:3000/compte/bienvenue?notification=bienvenue-google',
    );
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'aicha@gmail.com' } });
    expect(user.invitationCodeId).toBe(id);
  });

  it('renvoie vers la connexion un nouveau compte Google sans code', async () => {
    const res = await returnFromGoogle(agent());
    expect(res.headers.location).toBe('http://localhost:3000/connexion?erreur=invitation-requise');
    expect(cookieValue(res.headers['set-cookie'], SESSION_COOKIE)).toBeUndefined();
    const invalid = await returnFromGoogle(agent(), '?invitation=DHN-0000-0000');
    expect(invalid.headers.location).toBe(
      'http://localhost:3000/connexion?erreur=invitation-invalide',
    );
    expect(await prisma.user.count({ where: { email: 'aicha@gmail.com' } })).toBe(0);
  });

  it('vérifie le code avant de demander le nom, et le consomme à la fin', async () => {
    google.profile = { ...google.profile, firstName: null, lastName: null };
    const refused = await returnFromGoogle(agent());
    expect(refused.headers.location).toBe(
      'http://localhost:3000/connexion?erreur=invitation-requise',
    );

    const { id, code } = await createCode({ maxUses: 1 });
    const client = agent();
    const pending = await returnFromGoogle(client, `?invitation=${code}`);
    expect(pending.headers.location).toBe('http://localhost:3000/inscription/google');
    expect((await prisma.invitationCode.findUniqueOrThrow({ where: { id } })).usedCount).toBe(0);

    // Le code est pris par quelqu'un d'autre entre-temps.
    await signUp({ invitationCode: code }).expect(202);
    const late = await client
      .post('/api/v1/auth/google/complete')
      .send({ firstName: 'Aïcha', lastName: 'Dossou' })
      .expect(400);
    expect(late.body).toMatchObject({ code: 'INVITATION_INVALID' });
  });

  it('connecte sans code un compte Google déjà lié', async () => {
    const { code } = await createCode();
    await returnFromGoogle(agent(), `?invitation=${code}`);
    const client = agent();
    const res = await returnFromGoogle(client);
    expect(res.headers.location).toBe('http://localhost:3000/compte?notification=connexion-google');
    await client.get('/api/v1/auth/me').expect(200);
  });

  it('ne demande rien quand la bêta est ouverte', async () => {
    beta.inviteOnly = false;
    await signUp().expect(202);
    const res = await returnFromGoogle(agent());
    expect(res.headers.location).toBe(
      'http://localhost:3000/compte/bienvenue?notification=bienvenue-google',
    );
    const audit = await prisma.auditEvent.findFirstOrThrow({
      where: { action: 'auth.signup' },
      orderBy: { createdAt: 'asc' },
    });
    expect(audit.metadata).toBeNull();
  });
});
