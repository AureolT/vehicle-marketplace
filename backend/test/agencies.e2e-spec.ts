import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const OWNER_PHONE = '+2290190000001';
const MANAGER_PHONE = '+2290190000002';
const OUTSIDER_PHONE = '+2290190000003';
const agencyInput = {
  name: 'Bénin Auto Location',
  phone: '01 21 30 00 00',
  city: 'Cotonou',
  selfManaged: true,
};

type Actor = { cookie: string; id: string };

describe('Comptes Agence (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const sms = new FakeSmsSender();
  const http = () => request(app.getHttpServer());

  let owner: Actor;
  let manager: Actor;
  let outsider: Actor;

  async function createAgency(cookie = owner.cookie, extra: Record<string, unknown> = {}) {
    const res = await http()
      .post('/api/v1/agencies')
      .set('Cookie', cookie)
      .send({ ...agencyInput, ...extra });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  const invite = (agencyId: string, phone = MANAGER_PHONE, cookie = owner.cookie) =>
    http()
      .post(`/api/v1/agencies/${agencyId}/invitations`)
      .set('Cookie', cookie)
      .send({ phone, role: 'MANAGER' });

  async function inviteAndAccept(agencyId: string) {
    const invitation = await invite(agencyId).expect(201);
    await http()
      .post(`/api/v1/agency-invitations/${invitation.body.id}/accept`)
      .set('Cookie', manager.cookie)
      .expect(200);
  }

  const auditCount = (action: string) => prisma.auditEvent.count({ where: { action } });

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
    const make = async (phone: string, firstName: string) => {
      const { user, cookie } = await createUser(app, { phone, firstName });
      return { cookie, id: user.id };
    };
    owner = await make(OWNER_PHONE, 'Koffi');
    manager = await make(MANAGER_PHONE, 'Awa');
    outsider = await make(OUTSIDER_PHONE, 'Sêna');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('création', () => {
    it('fait du créateur qui gère lui-même le titulaire et le gérant', async () => {
      const res = await http()
        .post('/api/v1/agencies')
        .set('Cookie', owner.cookie)
        .send({ ...agencyInput, email: 'Contact@BeninAuto.bj' })
        .expect(201);
      expect(res.body).toMatchObject({
        name: 'Bénin Auto Location',
        phone: '+2290121300000',
        email: 'contact@beninauto.bj',
        status: 'PENDING_VERIFICATION',
        myRoles: ['OWNER', 'MANAGER'],
      });
      const members = await http()
        .get(`/api/v1/agencies/${res.body.id}/members`)
        .set('Cookie', owner.cookie)
        .expect(200);
      expect(members.body).toEqual([
        expect.objectContaining({ userId: owner.id, roles: ['OWNER', 'MANAGER'] }),
      ]);
      expect(sms.sent).toHaveLength(0);
      const event = await prisma.auditEvent.findFirstOrThrow({
        where: { action: 'agency.created' },
      });
      expect(event.metadata).toMatchObject({ selfManaged: true, roles: ['OWNER', 'MANAGER'] });
    });

    it('invite le gérant par SMS quand le créateur ne gère pas lui-même', async () => {
      const res = await http()
        .post('/api/v1/agencies')
        .set('Cookie', owner.cookie)
        .send({ ...agencyInput, selfManaged: false, managerPhone: '01 90 00 00 02' })
        .expect(201);
      expect(res.body.myRoles).toEqual(['OWNER']);
      expect(sms.sent.at(-1)).toMatchObject({ to: MANAGER_PHONE });
      expect(sms.sent.at(-1)?.message).toContain('http://localhost:3000/compte/agences');

      const mine = await http()
        .get('/api/v1/agency-invitations')
        .set('Cookie', manager.cookie)
        .expect(200);
      expect(mine.body).toEqual([
        expect.objectContaining({
          role: 'MANAGER',
          agency: { id: res.body.id, name: 'Bénin Auto Location' },
        }),
      ]);
      expect(await auditCount('agency.member.invited')).toBe(1);
    });

    it('exige le numéro du gérant, et un autre numéro que le sien', async () => {
      const missing = await http()
        .post('/api/v1/agencies')
        .set('Cookie', owner.cookie)
        .send({ ...agencyInput, selfManaged: false })
        .expect(400);
      expect(missing.body.message).toEqual(['managerPhone: numéro du gérant obligatoire']);
      await http()
        .post('/api/v1/agencies')
        .set('Cookie', owner.cookie)
        .send({ ...agencyInput, selfManaged: false, managerPhone: OWNER_PHONE })
        .expect(400);
      expect(await prisma.agency.count()).toBe(0);
    });

    it('exige un numéro vérifié pour créer une agence', async () => {
      await prisma.user.update({ where: { id: owner.id }, data: { phoneVerifiedAt: null } });
      const res = await http()
        .post('/api/v1/agencies')
        .set('Cookie', owner.cookie)
        .send(agencyInput)
        .expect(403);
      expect(res.body.message).toMatch(/Vérifiez votre numéro/);
    });

    it('ignore tout champ de rôle envoyé dans la requête', async () => {
      const res = await http()
        .post('/api/v1/agencies')
        .set('Cookie', owner.cookie)
        .send({
          ...agencyInput,
          selfManaged: false,
          managerPhone: MANAGER_PHONE,
          myRoles: ['MANAGER'],
          role: 'ADMIN',
        })
        .expect(201);
      expect(res.body.myRoles).toEqual(['OWNER']);
    });

    it('limite à 5 le nombre d’agences créées par utilisateur', async () => {
      for (let i = 0; i < 5; i++) await createAgency();
      const res = await http()
        .post('/api/v1/agencies')
        .set('Cookie', owner.cookie)
        .send(agencyInput)
        .expect(422);
      expect(res.body.message).toMatch(/nombre maximal d’agences/);
    });

    it('cache l’agence à un non-membre (404)', async () => {
      const agencyId = await createAgency();
      await http().get(`/api/v1/agencies/${agencyId}`).set('Cookie', outsider.cookie).expect(404);
      await http()
        .get(`/api/v1/agencies/${agencyId}/members`)
        .set('Cookie', outsider.cookie)
        .expect(404);
    });
  });

  describe('invitations', () => {
    it('le gérant invité accepte et reçoit le rôle Gérant', async () => {
      const agencyId = await createAgency(owner.cookie, {
        selfManaged: false,
        managerPhone: MANAGER_PHONE,
      });
      const [invitation] = (
        await http().get('/api/v1/agency-invitations').set('Cookie', manager.cookie).expect(200)
      ).body;
      const accepted = await http()
        .post(`/api/v1/agency-invitations/${invitation.id}/accept`)
        .set('Cookie', manager.cookie)
        .expect(200);
      expect(accepted.body).toMatchObject({ id: agencyId, myRoles: ['MANAGER'] });

      const members = await http()
        .get(`/api/v1/agencies/${agencyId}/members`)
        .set('Cookie', manager.cookie)
        .expect(200);
      expect(members.body.map((m: { roles: string[] }) => m.roles)).toEqual([
        ['OWNER'],
        ['MANAGER'],
      ]);
      expect(await auditCount('agency.invitation.accepted')).toBe(1);
    });

    it('réserve l’invitation des gérants au titulaire', async () => {
      const agencyId = await createAgency();
      await inviteAndAccept(agencyId);
      const res = await invite(agencyId, OUTSIDER_PHONE, manager.cookie).expect(403);
      expect(res.body.message).toBe('Action réservée au titulaire de l’agence.');
      await http()
        .get(`/api/v1/agencies/${agencyId}/invitations`)
        .set('Cookie', manager.cookie)
        .expect(200);
    });

    it('refuse d’inviter quelqu’un comme titulaire', async () => {
      const agencyId = await createAgency();
      await http()
        .post(`/api/v1/agencies/${agencyId}/invitations`)
        .set('Cookie', owner.cookie)
        .send({ phone: MANAGER_PHONE, role: 'OWNER' })
        .expect(400);
    });

    it('exige un numéro vérifié pour voir et accepter ses invitations', async () => {
      const agencyId = await createAgency();
      await prisma.user.update({ where: { id: manager.id }, data: { phoneVerifiedAt: null } });
      const invitation = await invite(agencyId).expect(201);
      await http().get('/api/v1/agency-invitations').set('Cookie', manager.cookie).expect(403);
      await http()
        .post(`/api/v1/agency-invitations/${invitation.body.id}/accept`)
        .set('Cookie', manager.cookie)
        .expect(403);
      expect(await prisma.agencyMember.count({ where: { userId: manager.id } })).toBe(0);
    });

    it('n’accepte une invitation qu’une seule fois et seulement par le bon numéro', async () => {
      const agencyId = await createAgency();
      const invitation = await invite(agencyId).expect(201);
      const accept = (cookie: string) =>
        http()
          .post(`/api/v1/agency-invitations/${invitation.body.id}/accept`)
          .set('Cookie', cookie);
      await accept(outsider.cookie).expect(404);
      await accept(manager.cookie).expect(200);
      await accept(manager.cookie).expect(404);
    });

    it('refuse une deuxième invitation en attente et un membre déjà présent', async () => {
      const agencyId = await createAgency();
      await invite(agencyId, OUTSIDER_PHONE).expect(201);
      expect((await invite(agencyId, OUTSIDER_PHONE)).status).toBe(409);
      await invite(agencyId, OWNER_PHONE).expect(409);
    });

    it('permet de refuser une invitation ou de l’annuler', async () => {
      const agencyId = await createAgency();
      const first = await invite(agencyId).expect(201);
      await http()
        .post(`/api/v1/agency-invitations/${first.body.id}/decline`)
        .set('Cookie', manager.cookie)
        .expect(204);
      const second = await invite(agencyId).expect(201);
      await http()
        .delete(`/api/v1/agencies/${agencyId}/invitations/${second.body.id}`)
        .set('Cookie', owner.cookie)
        .expect(204);
      const mine = await http()
        .get('/api/v1/agency-invitations')
        .set('Cookie', manager.cookie)
        .expect(200);
      expect(mine.body).toEqual([]);
      expect(await auditCount('agency.invitation.declined')).toBe(1);
      expect(await auditCount('agency.invitation.revoked')).toBe(1);
    });

    it('ignore une invitation de plus de 7 jours et permet d’en envoyer une nouvelle', async () => {
      const agencyId = await createAgency();
      const old = await invite(agencyId).expect(201);
      await prisma.$executeRaw`UPDATE agency_invitations SET created_at = now() - interval '8 days', expires_at = now() - interval '1 day'`;
      await http()
        .post(`/api/v1/agency-invitations/${old.body.id}/accept`)
        .set('Cookie', manager.cookie)
        .expect(404);
      await invite(agencyId).expect(201);
    });
  });

  describe('droits du titulaire et du gérant', () => {
    it('laisse le gérant modifier l’agence, et bloque une agence suspendue', async () => {
      const agencyId = await createAgency();
      await inviteAndAccept(agencyId);
      const updated = await http()
        .patch(`/api/v1/agencies/${agencyId}`)
        .set('Cookie', manager.cookie)
        .send({ city: 'Porto-Novo' })
        .expect(200);
      expect(updated.body).toMatchObject({ city: 'Porto-Novo', myRoles: ['MANAGER'] });

      await prisma.agency.update({ where: { id: agencyId }, data: { status: 'SUSPENDED' } });
      const blocked = await http()
        .patch(`/api/v1/agencies/${agencyId}`)
        .set('Cookie', owner.cookie)
        .send({ city: 'Parakou' })
        .expect(403);
      expect(blocked.body.message).toBe('Cette agence est suspendue.');
    });

    it('le titulaire qui délègue garde tous les droits de gestion', async () => {
      const agencyId = await createAgency(owner.cookie, {
        selfManaged: false,
        managerPhone: OUTSIDER_PHONE,
      });
      await http()
        .patch(`/api/v1/agencies/${agencyId}`)
        .set('Cookie', owner.cookie)
        .send({ city: 'Abomey-Calavi' })
        .expect(200);
    });

    it('le titulaire retire un gérant ; un gérant ne retire personne mais peut partir', async () => {
      const agencyId = await createAgency();
      await inviteAndAccept(agencyId);
      await http()
        .delete(`/api/v1/agencies/${agencyId}/members/${owner.id}`)
        .set('Cookie', manager.cookie)
        .expect(403);
      await http()
        .delete(`/api/v1/agencies/${agencyId}/members/${manager.id}`)
        .set('Cookie', manager.cookie)
        .expect(204);
      await inviteAndAccept(agencyId);
      await http()
        .delete(`/api/v1/agencies/${agencyId}/members/${manager.id}`)
        .set('Cookie', owner.cookie)
        .expect(204);
      expect(await auditCount('agency.member.left')).toBe(1);
      expect(await auditCount('agency.member.removed')).toBe(1);
    });

    it('le titulaire ne peut pas quitter l’agence sans transférer la titularité', async () => {
      const agencyId = await createAgency();
      const res = await http()
        .delete(`/api/v1/agencies/${agencyId}/members/${owner.id}`)
        .set('Cookie', owner.cookie)
        .expect(422);
      expect(res.body.message).toMatch(/transférez d’abord la titularité/);
    });

    it('la base refuse un second titulaire', async () => {
      const agencyId = await createAgency();
      await expect(
        prisma.agencyMember.create({ data: { agencyId, userId: outsider.id, role: 'OWNER' } }),
      ).rejects.toThrow();
    });
  });

  describe('transfert de titularité', () => {
    async function requestCode(agencyId: string) {
      await http()
        .post(`/api/v1/agencies/${agencyId}/ownership/request-code`)
        .set('Cookie', owner.cookie)
        .expect(202);
      return sms.lastCodeFor(OWNER_PHONE);
    }

    const transfer = (agencyId: string, body: Record<string, string>, cookie = owner.cookie) =>
      http().post(`/api/v1/agencies/${agencyId}/ownership`).set('Cookie', cookie).send(body);

    it('confie la titularité à un gérant avec le code SMS ; l’ancien titulaire reste gérant', async () => {
      const agencyId = await createAgency();
      await inviteAndAccept(agencyId);
      const code = await requestCode(agencyId);

      const res = await transfer(agencyId, { newOwnerId: manager.id, code }).expect(200);
      expect(res.body.myRoles).toEqual(['MANAGER']);

      const members = await http()
        .get(`/api/v1/agencies/${agencyId}/members`)
        .set('Cookie', manager.cookie)
        .expect(200);
      expect(members.body).toEqual([
        expect.objectContaining({ userId: manager.id, roles: ['OWNER', 'MANAGER'] }),
        expect.objectContaining({ userId: owner.id, roles: ['MANAGER'] }),
      ]);
      const event = await prisma.auditEvent.findFirstOrThrow({
        where: { action: 'agency.ownership.transferred' },
      });
      expect(event.metadata).toEqual({ fromUserId: owner.id, toUserId: manager.id });

      await http()
        .delete(`/api/v1/agencies/${agencyId}/members/${owner.id}`)
        .set('Cookie', owner.cookie)
        .expect(204);
    });

    it('refuse un code faux sans rien changer', async () => {
      const agencyId = await createAgency();
      await inviteAndAccept(agencyId);
      await requestCode(agencyId);
      await transfer(agencyId, { newOwnerId: manager.id, code: '000000' }).expect(400);
      expect(
        await prisma.agencyMember.count({ where: { agencyId, userId: owner.id, role: 'OWNER' } }),
      ).toBe(1);
    });

    it('n’accepte qu’un gérant de l’agence au numéro vérifié comme nouveau titulaire', async () => {
      const agencyId = await createAgency();
      await inviteAndAccept(agencyId);
      const code = await requestCode(agencyId);
      await transfer(agencyId, { newOwnerId: outsider.id, code }).expect(422);
      await prisma.user.update({ where: { id: manager.id }, data: { phoneVerifiedAt: null } });
      const res = await transfer(agencyId, { newOwnerId: manager.id, code }).expect(422);
      expect(res.body.message).toMatch(/vérifier son numéro/);
    });

    it('réserve le transfert au titulaire', async () => {
      const agencyId = await createAgency();
      await inviteAndAccept(agencyId);
      await http()
        .post(`/api/v1/agencies/${agencyId}/ownership/request-code`)
        .set('Cookie', manager.cookie)
        .expect(403);
      await transfer(agencyId, { newOwnerId: manager.id, code: '123456' }, manager.cookie).expect(
        403,
      );
    });
  });
});
