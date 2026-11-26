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

const MANAGER_PHONE = '+2290190000001';
const STAFF_PHONE = '+2290190000002';
const OUTSIDER_PHONE = '+2290190000003';
const agencyInput = { name: 'Bénin Auto Location', phone: '01 21 30 00 00', city: 'Cotonou' };

describe('Comptes Agence (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const sms = new FakeSmsSender();
  const http = () => request(app.getHttpServer());

  let manager: { cookie: string; id: string };
  let staff: { cookie: string; id: string };
  let outsider: { cookie: string; id: string };

  async function createAgency(cookie = manager.cookie) {
    const res = await http().post('/api/v1/agencies').set('Cookie', cookie).send(agencyInput);
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  async function inviteAndAccept(agencyId: string, role: 'MANAGER' | 'STAFF' = 'STAFF') {
    const invitation = await http()
      .post(`/api/v1/agencies/${agencyId}/invitations`)
      .set('Cookie', manager.cookie)
      .send({ phone: STAFF_PHONE, role })
      .expect(201);
    await http()
      .post(`/api/v1/agency-invitations/${invitation.body.id}/accept`)
      .set('Cookie', staff.cookie)
      .expect(200);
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
    const make = async (phone: string, firstName: string) => {
      const { user, cookie } = await createUser(app, { phone, firstName });
      return { cookie, id: user.id };
    };
    manager = await make(MANAGER_PHONE, 'Mireille');
    staff = await make(STAFF_PHONE, 'Koffi');
    outsider = await make(OUTSIDER_PHONE, 'Sêna');
  });

  afterAll(async () => {
    await app.close();
  });

  describe('création et consultation', () => {
    it('crée une agence dont le créateur est gérant, en attente de vérification', async () => {
      const res = await http()
        .post('/api/v1/agencies')
        .set('Cookie', manager.cookie)
        .send({ ...agencyInput, email: 'Contact@BeninAuto.bj' })
        .expect(201);
      expect(res.body).toMatchObject({
        name: 'Bénin Auto Location',
        phone: '+2290121300000',
        email: 'contact@beninauto.bj',
        city: 'Cotonou',
        countryCode: 'BJ',
        status: 'PENDING_VERIFICATION',
        myRole: 'MANAGER',
      });
      const mine = await http()
        .get('/api/v1/agencies/mine')
        .set('Cookie', manager.cookie)
        .expect(200);
      expect(mine.body).toHaveLength(1);
    });

    it('limite à 5 le nombre d’agences créées par utilisateur', async () => {
      for (let i = 0; i < 5; i++) await createAgency();
      const res = await http()
        .post('/api/v1/agencies')
        .set('Cookie', manager.cookie)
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
    it('invite par SMS, puis la personne accepte et devient gestionnaire', async () => {
      const agencyId = await createAgency();
      const invitation = await http()
        .post(`/api/v1/agencies/${agencyId}/invitations`)
        .set('Cookie', manager.cookie)
        .send({ phone: '01 90 00 00 02', role: 'STAFF' })
        .expect(201);
      expect(invitation.body).toMatchObject({
        phone: STAFF_PHONE,
        role: 'STAFF',
        agency: { id: agencyId, name: 'Bénin Auto Location' },
        invitedBy: { firstName: 'Mireille' },
      });
      expect(sms.sent.at(-1)).toMatchObject({ to: STAFF_PHONE });
      expect(sms.sent.at(-1)?.message).toContain('Bénin Auto Location');

      const mine = await http()
        .get('/api/v1/agency-invitations')
        .set('Cookie', staff.cookie)
        .expect(200);
      expect(mine.body.map((i: { id: string }) => i.id)).toEqual([invitation.body.id]);

      const accepted = await http()
        .post(`/api/v1/agency-invitations/${invitation.body.id}/accept`)
        .set('Cookie', staff.cookie)
        .expect(200);
      expect(accepted.body).toMatchObject({ id: agencyId, myRole: 'STAFF' });

      const members = await http()
        .get(`/api/v1/agencies/${agencyId}/members`)
        .set('Cookie', staff.cookie)
        .expect(200);
      expect(members.body.map((m: { role: string }) => m.role)).toEqual(['MANAGER', 'STAFF']);
    });

    it('exige un numéro vérifié pour voir et accepter ses invitations', async () => {
      const agencyId = await createAgency();
      await prisma.user.update({ where: { id: staff.id }, data: { phoneVerifiedAt: null } });
      const invitation = await http()
        .post(`/api/v1/agencies/${agencyId}/invitations`)
        .set('Cookie', manager.cookie)
        .send({ phone: STAFF_PHONE, role: 'STAFF' })
        .expect(201);
      await http().get('/api/v1/agency-invitations').set('Cookie', staff.cookie).expect(403);
      await http()
        .post(`/api/v1/agency-invitations/${invitation.body.id}/accept`)
        .set('Cookie', staff.cookie)
        .expect(403);
      expect(await prisma.agencyMember.count({ where: { userId: staff.id } })).toBe(0);
    });

    it('n’accepte une invitation qu’une seule fois et seulement par le bon numéro', async () => {
      const agencyId = await createAgency();
      const invitation = await http()
        .post(`/api/v1/agencies/${agencyId}/invitations`)
        .set('Cookie', manager.cookie)
        .send({ phone: STAFF_PHONE, role: 'STAFF' })
        .expect(201);
      await http()
        .post(`/api/v1/agency-invitations/${invitation.body.id}/accept`)
        .set('Cookie', outsider.cookie)
        .expect(404);
      await http()
        .post(`/api/v1/agency-invitations/${invitation.body.id}/accept`)
        .set('Cookie', staff.cookie)
        .expect(200);
      await http()
        .post(`/api/v1/agency-invitations/${invitation.body.id}/accept`)
        .set('Cookie', staff.cookie)
        .expect(404);
    });

    it('refuse une deuxième invitation en attente et un membre déjà présent', async () => {
      const agencyId = await createAgency();
      const send = () =>
        http()
          .post(`/api/v1/agencies/${agencyId}/invitations`)
          .set('Cookie', manager.cookie)
          .send({ phone: OUTSIDER_PHONE, role: 'STAFF' });
      await send().expect(201);
      expect((await send()).status).toBe(409);
      await http()
        .post(`/api/v1/agencies/${agencyId}/invitations`)
        .set('Cookie', manager.cookie)
        .send({ phone: MANAGER_PHONE, role: 'STAFF' })
        .expect(409);
    });

    it('permet de refuser une invitation ou de l’annuler', async () => {
      const agencyId = await createAgency();
      const first = await http()
        .post(`/api/v1/agencies/${agencyId}/invitations`)
        .set('Cookie', manager.cookie)
        .send({ phone: STAFF_PHONE, role: 'STAFF' })
        .expect(201);
      await http()
        .post(`/api/v1/agency-invitations/${first.body.id}/decline`)
        .set('Cookie', staff.cookie)
        .expect(204);

      const second = await http()
        .post(`/api/v1/agencies/${agencyId}/invitations`)
        .set('Cookie', manager.cookie)
        .send({ phone: STAFF_PHONE, role: 'STAFF' })
        .expect(201);
      await http()
        .delete(`/api/v1/agencies/${agencyId}/invitations/${second.body.id}`)
        .set('Cookie', manager.cookie)
        .expect(204);
      const mine = await http()
        .get('/api/v1/agency-invitations')
        .set('Cookie', staff.cookie)
        .expect(200);
      expect(mine.body).toEqual([]);
    });

    it('ignore une invitation expirée et permet d’en envoyer une nouvelle', async () => {
      const agencyId = await createAgency();
      const old = await http()
        .post(`/api/v1/agencies/${agencyId}/invitations`)
        .set('Cookie', manager.cookie)
        .send({ phone: STAFF_PHONE, role: 'STAFF' })
        .expect(201);
      await prisma.$executeRaw`UPDATE agency_invitations SET created_at = now() - interval '8 days', expires_at = now() - interval '1 day'`;

      await http()
        .post(`/api/v1/agency-invitations/${old.body.id}/accept`)
        .set('Cookie', staff.cookie)
        .expect(404);
      await http()
        .post(`/api/v1/agencies/${agencyId}/invitations`)
        .set('Cookie', manager.cookie)
        .send({ phone: STAFF_PHONE, role: 'STAFF' })
        .expect(201);
    });

    it('réserve les invitations au gérant', async () => {
      const agencyId = await createAgency();
      await inviteAndAccept(agencyId);
      const res = await http()
        .post(`/api/v1/agencies/${agencyId}/invitations`)
        .set('Cookie', staff.cookie)
        .send({ phone: OUTSIDER_PHONE, role: 'STAFF' })
        .expect(403);
      expect(res.body.message).toBe('Action réservée au gérant de l’agence.');
    });
  });

  describe('membres et rôles', () => {
    it('empêche de retirer ou rétrograder le dernier gérant', async () => {
      const agencyId = await createAgency();
      await inviteAndAccept(agencyId);
      await http()
        .patch(`/api/v1/agencies/${agencyId}/members/${manager.id}`)
        .set('Cookie', manager.cookie)
        .send({ role: 'STAFF' })
        .expect(422);
      const res = await http()
        .delete(`/api/v1/agencies/${agencyId}/members/${manager.id}`)
        .set('Cookie', manager.cookie)
        .expect(422);
      expect(res.body.message).toBe('L’agence doit garder au moins un gérant.');
    });

    it('permet de passer la main : promouvoir un gestionnaire, puis quitter', async () => {
      const agencyId = await createAgency();
      await inviteAndAccept(agencyId);
      await http()
        .patch(`/api/v1/agencies/${agencyId}/members/${staff.id}`)
        .set('Cookie', manager.cookie)
        .send({ role: 'MANAGER' })
        .expect(200);
      await http()
        .delete(`/api/v1/agencies/${agencyId}/members/${manager.id}`)
        .set('Cookie', manager.cookie)
        .expect(204);
      await http().get(`/api/v1/agencies/${agencyId}`).set('Cookie', manager.cookie).expect(404);
      const agency = await http()
        .get(`/api/v1/agencies/${agencyId}`)
        .set('Cookie', staff.cookie)
        .expect(200);
      expect(agency.body.myRole).toBe('MANAGER');
    });

    it('permet à un gestionnaire de quitter, mais pas de retirer quelqu’un', async () => {
      const agencyId = await createAgency();
      await inviteAndAccept(agencyId);
      await http()
        .delete(`/api/v1/agencies/${agencyId}/members/${manager.id}`)
        .set('Cookie', staff.cookie)
        .expect(403);
      await http()
        .delete(`/api/v1/agencies/${agencyId}/members/${staff.id}`)
        .set('Cookie', staff.cookie)
        .expect(204);
    });

    it('réserve la modification de l’agence au gérant et bloque une agence suspendue', async () => {
      const agencyId = await createAgency();
      await inviteAndAccept(agencyId);
      await http()
        .patch(`/api/v1/agencies/${agencyId}`)
        .set('Cookie', staff.cookie)
        .send({ city: 'Porto-Novo' })
        .expect(403);
      const updated = await http()
        .patch(`/api/v1/agencies/${agencyId}`)
        .set('Cookie', manager.cookie)
        .send({ city: 'Porto-Novo' })
        .expect(200);
      expect(updated.body.city).toBe('Porto-Novo');

      await prisma.agency.update({ where: { id: agencyId }, data: { status: 'SUSPENDED' } });
      const blocked = await http()
        .patch(`/api/v1/agencies/${agencyId}`)
        .set('Cookie', manager.cookie)
        .send({ city: 'Parakou' })
        .expect(403);
      expect(blocked.body.message).toBe('Cette agence est suspendue.');
    });
  });

  it("trace les actions dans le journal d'audit", async () => {
    const agencyId = await createAgency();
    await inviteAndAccept(agencyId);
    const actions = (await prisma.auditEvent.findMany({ where: { targetId: agencyId } })).map(
      (event) => event.action,
    );
    expect(actions).toEqual(
      expect.arrayContaining([
        'agency.created',
        'agency.member.invited',
        'agency.invitation.accepted',
      ]),
    );
  });
});
