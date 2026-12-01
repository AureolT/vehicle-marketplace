import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import {
  inDays,
  publishedVehicle,
  randomPhone,
  verifiedRenter,
  verifyPerson,
} from './support/bookings.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

describe('Chauffeurs d’agence (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const sms = new FakeSmsSender();
  let owner: Actor;
  let manager: Actor;
  let renter: Actor;
  let agencyId: string;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());

  const invite = (role: 'DRIVER' | 'MANAGER', phone: string, cookie = owner.cookie) =>
    http()
      .post(`/api/v1/agencies/${agencyId}/invitations`)
      .set('Cookie', cookie)
      .send({ phone, role });

  // Chauffeur de l'agence, invité par la gérante, au permis vérifié sauf indication contraire.
  const driver = async ({ license = true }: { license?: boolean } = {}) => {
    const phone = randomPhone();
    const user = await createUser(app, { phone, firstName: 'Sèna', lastName: 'Dossou' });
    const invitation = await invite('DRIVER', phone, manager.cookie).expect(201);
    await http()
      .post(`/api/v1/agency-invitations/${invitation.body.id}/accept`)
      .set('Cookie', user.cookie)
      .expect(200);
    if (license) await verifyPerson(app, user.user.id, 'DRIVER_LICENSE');
    return user;
  };

  // Location avec chauffeur, 7 jours : 157 500 + 70 000 FCFA.
  const acceptedBooking = async ({
    from = 10,
    vehicle = vehicleId,
    cookie = renter.cookie,
  }: { from?: number; vehicle?: string; cookie?: string } = {}) => {
    const res = await http()
      .post('/api/v1/bookings')
      .set('Cookie', cookie)
      .send({
        vehicleId: vehicle,
        startsOn: inDays(from),
        endsOn: inDays(from + 6),
        withDriver: true,
        expectedTotalAmount: 227_500,
      })
      .expect(201);
    await http()
      .post(`/api/v1/bookings/received/${res.body.id}/accept`)
      .set('Cookie', owner.cookie)
      .expect(200);
    return res.body.id as string;
  };

  const assign = (bookingId: string, driverId: string, cookie = manager.cookie) =>
    http()
      .put(`/api/v1/bookings/received/${bookingId}/driver`)
      .set('Cookie', cookie)
      .send({ driverId });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SmsSender)
      .useValue(sms)
      .compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetState(app);
    sms.clear();
    owner = await createUser(app, { roles: ['RENTER', 'OWNER'], firstName: 'Koffi' });
    manager = await createUser(app, { firstName: 'Awa' });
    renter = await verifiedRenter(app);
    agencyId = (
      await prisma.agency.create({
        data: {
          name: 'Cotonou Auto Location',
          phone: '+2290196000001',
          city: 'Cotonou',
          status: 'VERIFIED',
          createdById: owner.user.id,
          members: {
            create: [
              { userId: owner.user.id, role: 'OWNER' },
              { userId: manager.user.id, role: 'MANAGER' },
            ],
          },
        },
      })
    ).id;
    vehicleId = await publishedVehicle(app, { ownerUserId: null, agencyId });
  });

  it('laisse le titulaire et la gérante inviter un chauffeur, mais pas la gérante inviter un gérant', async () => {
    const sena = await driver();
    const agencies = await http()
      .get('/api/v1/agencies/mine')
      .set('Cookie', sena.cookie)
      .expect(200);
    expect(agencies.body).toMatchObject([{ id: agencyId, myRoles: ['DRIVER'] }]);
    expect(sms.sent).toHaveLength(1);

    await invite('DRIVER', randomPhone()).expect(201);
    await invite('MANAGER', randomPhone(), manager.cookie).expect(403);
    const invitations = await http()
      .get(`/api/v1/agencies/${agencyId}/invitations`)
      .set('Cookie', manager.cookie)
      .expect(200);
    expect(invitations.body).toHaveLength(1);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'agency.member.invited', targetId: agencyId },
      }),
    ).toBe(2);
  });

  it('ne montre au chauffeur ni les demandes, ni les véhicules, ni l’équipe', async () => {
    const sena = await driver();
    const bookingId = await acceptedBooking();

    const received = await http()
      .get('/api/v1/bookings/received')
      .set('Cookie', sena.cookie)
      .expect(200);
    expect(received.body.total).toBe(0);
    await http()
      .get(`/api/v1/bookings/received/${bookingId}`)
      .set('Cookie', sena.cookie)
      .expect(404);
    await http()
      .post(`/api/v1/bookings/received/${bookingId}/accept`)
      .set('Cookie', sena.cookie)
      .expect(404);
    await assign(bookingId, sena.user.id, sena.cookie).expect(404);
    await http().get(`/api/v1/agencies/${agencyId}/members`).set('Cookie', sena.cookie).expect(403);
    await http()
      .get(`/api/v1/agencies/${agencyId}/vehicles`)
      .set('Cookie', sena.cookie)
      .expect(403);
    await http()
      .get(`/api/v1/vehicles/${vehicleId}/unavailabilities`)
      .set('Cookie', sena.cookie)
      .expect(403);
    await invite('DRIVER', randomPhone(), sena.cookie).expect(403);
  });

  it('affecte un chauffeur vérifié et lui montre sa mission sans aucun montant', async () => {
    const sena = await driver();
    const bookingId = await acceptedBooking();

    const candidates = await http()
      .get(`/api/v1/bookings/received/${bookingId}/drivers`)
      .set('Cookie', manager.cookie)
      .expect(200);
    expect(candidates.body).toEqual([
      {
        id: sena.user.id,
        firstName: 'Sèna',
        lastName: 'Dossou',
        driverLicenseVerified: true,
        available: true,
        assigned: false,
      },
    ]);

    const res = await assign(bookingId, sena.user.id).expect(200);
    expect(res.body.driver).toEqual({ id: sena.user.id, firstName: 'Sèna', lastName: 'Dossou' });
    const notice = await prisma.notification.findFirstOrThrow({
      where: { userId: sena.user.id, type: 'MISSION_ASSIGNED' },
    });
    expect(notice).toMatchObject({
      title: 'Nouvelle mission',
      link: `/compte/missions/${bookingId}`,
    });
    expect(notice.body).toContain('pour Rodrigue A.');
    expect(
      await prisma.auditEvent.count({
        where: { action: 'booking.driver_assigned', targetId: bookingId },
      }),
    ).toBe(1);

    const missions = await http()
      .get('/api/v1/bookings/missions')
      .set('Cookie', sena.cookie)
      .expect(200);
    expect(missions.body).toMatchObject({ total: 1, data: [{ id: bookingId }] });
    const mission = await http()
      .get(`/api/v1/bookings/missions/${bookingId}`)
      .set('Cookie', sena.cookie)
      .expect(200);
    expect(mission.body).toMatchObject({
      status: 'ACCEPTED',
      agency: { name: 'Cotonou Auto Location' },
      vehicle: { make: 'Toyota', model: 'RAV4', color: 'Gris' },
      pickup: { city: 'Cotonou', district: 'Cadjèhoun' },
      renter: { firstName: 'Rodrigue', lastName: 'A.', phone: null },
    });
    expect(mission.body.vehicle.registrationNumber).toMatch(/^RB /);
    expect(JSON.stringify(mission.body)).not.toMatch(/Amount|Price|deposit|commission/i);

    await prisma.booking.update({ where: { id: bookingId }, data: { status: 'CONFIRMED' } });
    const paid = await http()
      .get(`/api/v1/bookings/missions/${bookingId}`)
      .set('Cookie', sena.cookie)
      .expect(200);
    expect(paid.body.renter).toMatchObject({ lastName: 'Agossou' });
    expect(paid.body.renter.phone).toMatch(/^\+22901\d{8}$/);

    const other = await driver();
    await http()
      .get(`/api/v1/bookings/missions/${bookingId}`)
      .set('Cookie', other.cookie)
      .expect(404);
    expect(sms.sent.filter((message) => message.message.includes('mission'))).toEqual([]);
  });

  it('refuse les affectations impossibles', async () => {
    const sena = await driver();
    const unverified = await driver({ license: false });
    const bookingId = await acceptedBooking();

    expect((await assign(bookingId, unverified.user.id).expect(422)).body.message).toBe(
      'Le permis de ce chauffeur n’est pas vérifié.',
    );
    expect((await assign(bookingId, manager.user.id).expect(422)).body.message).toBe(
      'Cette personne n’est pas chauffeur de l’agence.',
    );

    const selfDrive = await http()
      .post('/api/v1/bookings')
      .set('Cookie', renter.cookie)
      .send({
        vehicleId,
        startsOn: inDays(40),
        endsOn: inDays(46),
        withDriver: false,
        expectedTotalAmount: 157_500,
      })
      .expect(201);
    await assign(selfDrive.body.id, sena.user.id).expect(409);

    const pending = await http()
      .post('/api/v1/bookings')
      .set('Cookie', renter.cookie)
      .send({
        vehicleId,
        startsOn: inDays(60),
        endsOn: inDays(66),
        withDriver: true,
        expectedTotalAmount: 227_500,
      })
      .expect(201);
    expect((await assign(pending.body.id, sena.user.id).expect(409)).body.message).toBe(
      'Acceptez d’abord la demande pour affecter un chauffeur.',
    );

    const individual = await publishedVehicle(app, { ownerUserId: owner.user.id });
    const res = await http()
      .post('/api/v1/bookings')
      .set('Cookie', renter.cookie)
      .send({
        vehicleId: individual,
        startsOn: inDays(10),
        endsOn: inDays(16),
        withDriver: true,
        expectedTotalAmount: 227_500,
      })
      .expect(201);
    await http()
      .post(`/api/v1/bookings/received/${res.body.id}/accept`)
      .set('Cookie', owner.cookie)
      .expect(200);
    await assign(res.body.id, sena.user.id, owner.cookie).expect(409);

    await prisma.agency.update({ where: { id: agencyId }, data: { status: 'SUSPENDED' } });
    await assign(bookingId, sena.user.id).expect(403);
  });

  it('n’affecte jamais un chauffeur à deux missions qui se chevauchent', async () => {
    const sena = await driver();
    const secondVehicle = await publishedVehicle(app, { ownerUserId: null, agencyId });
    const other = await verifiedRenter(app);
    const first = await acceptedBooking();
    const second = await acceptedBooking({
      vehicle: secondVehicle,
      from: 14,
      cookie: other.cookie,
    });

    const results = await Promise.all([assign(first, sena.user.id), assign(second, sena.user.id)]);
    expect(results.map((res) => res.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(results.find((res) => res.status === 409)!.body.code).toBe('DRIVER_UNAVAILABLE');

    const busy = results[0]!.status === 200 ? second : first;
    const candidates = await http()
      .get(`/api/v1/bookings/received/${busy}/drivers`)
      .set('Cookie', manager.cookie)
      .expect(200);
    expect(candidates.body[0]).toMatchObject({ available: false, assigned: false });
  });

  it('prévient les chauffeurs quand on change, retire ou annule la mission', async () => {
    const sena = await driver();
    const kossi = await driver();
    const bookingId = await acceptedBooking();
    await assign(bookingId, sena.user.id).expect(200);

    await assign(bookingId, kossi.user.id).expect(200);
    expect(
      await prisma.notification.count({ where: { userId: sena.user.id, type: 'MISSION_REMOVED' } }),
    ).toBe(1);
    expect(
      await prisma.notification.count({
        where: { userId: kossi.user.id, type: 'MISSION_ASSIGNED' },
      }),
    ).toBe(1);

    const removed = await http()
      .delete(`/api/v1/bookings/received/${bookingId}/driver`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(removed.body.driver).toBeNull();
    await http()
      .delete(`/api/v1/bookings/received/${bookingId}/driver`)
      .set('Cookie', owner.cookie)
      .expect(409);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'booking.driver_unassigned', targetId: bookingId },
      }),
    ).toBe(1);

    await assign(bookingId, sena.user.id).expect(200);
    await http()
      .post(`/api/v1/bookings/mine/${bookingId}/cancel`)
      .set('Cookie', renter.cookie)
      .send({})
      .expect(200);
    const cancelled = await prisma.notification.findMany({
      where: { userId: sena.user.id, type: 'MISSION_REMOVED' },
      orderBy: { createdAt: 'desc' },
    });
    expect(cancelled[0]!.title).toBe('Mission annulée');
    const missions = await http()
      .get('/api/v1/bookings/missions')
      .set('Cookie', sena.cookie)
      .expect(200);
    expect(missions.body.total).toBe(0);
  });

  it('retire ses missions à venir au chauffeur qui part et prévient l’agence', async () => {
    const sena = await driver();
    const bookingId = await acceptedBooking();
    await assign(bookingId, sena.user.id).expect(200);

    await http()
      .delete(`/api/v1/agencies/${agencyId}/members/${sena.user.id}`)
      .set('Cookie', sena.cookie)
      .expect(204);
    expect(
      (await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })).driverId,
    ).toBeNull();
    const alerts = await prisma.notification.findMany({
      where: { type: 'AGENCY_DRIVER_LEFT' },
      select: { userId: true, body: true },
    });
    expect(alerts.map(({ userId }) => userId).sort()).toEqual(
      [owner.user.id, manager.user.id].sort(),
    );
    expect(alerts[0]!.body).toContain('Sèna Dossou a quitté l’agence : 1 mission à venir');
    const audit = await prisma.auditEvent.findFirstOrThrow({
      where: { action: 'agency.member.left' },
    });
    expect(audit.metadata).toMatchObject({ releasedMissions: [bookingId] });

    const kossi = await driver();
    await http()
      .delete(`/api/v1/agencies/${agencyId}/members/${kossi.user.id}`)
      .set('Cookie', manager.cookie)
      .expect(204);
    const otherManager = await createUser(app, { phone: randomPhone() });
    await prisma.agencyMember.create({
      data: { agencyId, userId: otherManager.user.id, role: 'MANAGER' },
    });
    await http()
      .delete(`/api/v1/agencies/${agencyId}/members/${otherManager.user.id}`)
      .set('Cookie', manager.cookie)
      .expect(403);
  });
});
