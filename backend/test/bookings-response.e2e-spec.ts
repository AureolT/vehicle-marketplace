import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { inDays, publishedVehicle, verifiedRenter } from './support/bookings.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

describe('Réponse à une demande de réservation (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const sms = new FakeSmsSender();
  let owner: Actor;
  let renter: Actor;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());

  // 7 jours à 25 000 FCFA avec 10 % à la semaine : 157 500 FCFA.
  const requestBooking = async (
    cookie: string,
    {
      from = 10,
      to = 16,
      vehicle = vehicleId,
    }: { from?: number; to?: number; vehicle?: string } = {},
  ) => {
    const days = to - from + 1;
    const base = days * 25_000;
    const res = await http()
      .post('/api/v1/bookings')
      .set('Cookie', cookie)
      .send({
        vehicleId: vehicle,
        startsOn: inDays(from),
        endsOn: inDays(to),
        expectedTotalAmount: days >= 7 ? base - Math.floor(base / 10) : base,
      })
      .expect(201);
    return res.body.id as string;
  };

  const accept = (id: string, cookie = owner.cookie) =>
    http().post(`/api/v1/bookings/received/${id}/accept`).set('Cookie', cookie);
  const decline = (id: string, body: object, cookie = owner.cookie) =>
    http().post(`/api/v1/bookings/received/${id}/decline`).set('Cookie', cookie).send(body);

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
    renter = await verifiedRenter(app);
    vehicleId = await publishedVehicle(app, { ownerUserId: owner.user.id });
  });

  it('accepte une demande : dates bloquées, délai de paiement, locataire prévenu', async () => {
    const id = await requestBooking(renter.cookie);
    const before = Date.now();
    const res = await accept(id).expect(200);

    expect(res.body).toMatchObject({ id, status: 'ACCEPTED', available: null });
    const payBy = new Date(res.body.payBy).getTime();
    expect(payBy - before).toBeGreaterThanOrEqual(12 * 3600 * 1000 - 1000);
    expect(payBy - Date.now()).toBeLessThanOrEqual(12 * 3600 * 1000);

    const blocked = await prisma.vehicleUnavailability.findUniqueOrThrow({
      where: { bookingId: id },
    });
    expect(blocked).toMatchObject({ vehicleId, createdById: owner.user.id });
    const listing = await http()
      .get(`/api/v1/listings/${vehicleId}?startsOn=${inDays(12)}&endsOn=${inDays(13)}`)
      .expect(200);
    expect(listing.body.available).toBe(false);
    const search = await http()
      .get(`/api/v1/listings?city=cotonou&startsOn=${inDays(12)}&endsOn=${inDays(13)}`)
      .expect(200);
    expect(search.body.total).toBe(0);

    const [notification] = await prisma.notification.findMany({
      where: { userId: renter.user.id, type: 'BOOKING_ACCEPTED' },
    });
    expect(notification).toMatchObject({
      title: 'Demande acceptée',
      link: `/compte/reservations/${id}`,
    });
    expect(notification!.body).toContain('Koffi H. accepte votre demande pour la Toyota RAV4');

    const mine = await http()
      .get(`/api/v1/bookings/mine/${id}`)
      .set('Cookie', renter.cookie)
      .expect(200);
    expect(mine.body).toMatchObject({ status: 'ACCEPTED', payBy: res.body.payBy });
    expect(
      await prisma.bookingEvent.count({
        where: { bookingId: id, toStatus: 'ACCEPTED', actorId: owner.user.id },
      }),
    ).toBe(1);
    expect(
      await prisma.auditEvent.count({ where: { action: 'booking.accepted', targetId: id } }),
    ).toBe(1);
    expect(sms.sent).toEqual([]);
  });

  it('refuse automatiquement les demandes en attente qui chevauchent', async () => {
    const second = await verifiedRenter(app);
    const third = await verifiedRenter(app);
    const id = await requestBooking(renter.cookie);
    const overlapping = await requestBooking(second.cookie, { from: 15, to: 21 });
    const later = await requestBooking(third.cookie, { from: 17, to: 23 });

    await accept(id).expect(200);

    const statuses = await prisma.booking.findMany({
      where: { id: { in: [overlapping, later] } },
      select: { id: true, status: true, declineReason: true, respondedById: true },
    });
    expect(statuses).toEqual(
      expect.arrayContaining([
        {
          id: overlapping,
          status: 'DECLINED',
          declineReason: 'VEHICLE_UNAVAILABLE',
          respondedById: null,
        },
        { id: later, status: 'PENDING', declineReason: null, respondedById: null },
      ]),
    );
    const [notification] = await prisma.notification.findMany({
      where: { userId: second.user.id, type: 'BOOKING_DECLINED' },
    });
    expect(notification!.body).toContain('Motif : véhicule indisponible.');
    expect(
      await prisma.bookingEvent.count({
        where: { bookingId: overlapping, toStatus: 'DECLINED', actorId: null },
      }),
    ).toBe(1);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'booking.auto_declined', targetId: overlapping },
      }),
    ).toBe(1);
  });

  it('n’accepte qu’une demande quand deux réponses arrivent en même temps', async () => {
    const second = await verifiedRenter(app);
    const first = await requestBooking(renter.cookie);
    const other = await requestBooking(second.cookie, { from: 14, to: 20 });

    const results = await Promise.all([accept(first), accept(other)]);
    expect(results.map((res) => res.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(await prisma.booking.count({ where: { status: 'ACCEPTED' } })).toBe(1);
    expect(await prisma.vehicleUnavailability.count({ where: { vehicleId } })).toBe(1);
  });

  it('refuse une demande avec un motif, sans montrer le commentaire sur le profil', async () => {
    const id = await requestBooking(renter.cookie);
    await decline(id, {}).expect(400);
    await decline(id, { reason: 'NOT_A_REASON' }).expect(400);

    const res = await decline(id, { reason: 'RENTER_PROFILE', comment: 'Trop jeune.' }).expect(200);
    expect(res.body).toMatchObject({
      status: 'DECLINED',
      declineReason: 'RENTER_PROFILE',
      declineComment: 'Trop jeune.',
    });
    const mine = await http()
      .get(`/api/v1/bookings/mine/${id}`)
      .set('Cookie', renter.cookie)
      .expect(200);
    expect(mine.body).toMatchObject({
      status: 'DECLINED',
      declineReason: 'RENTER_PROFILE',
      declineComment: null,
    });
    const [notification] = await prisma.notification.findMany({
      where: { userId: renter.user.id, type: 'BOOKING_DECLINED' },
    });
    expect(notification!.body).toContain('Motif : profil du locataire non adapté.');
    expect(notification!.body).not.toContain('Trop jeune');
    expect(await prisma.vehicleUnavailability.count()).toBe(0);
    expect(
      await prisma.auditEvent.count({ where: { action: 'booking.declined', targetId: id } }),
    ).toBe(1);

    const other = await requestBooking(renter.cookie, { from: 20, to: 26 });
    await decline(other, { reason: 'OTHER', comment: 'Véhicule en révision.' }).expect(200);
    const shown = await http()
      .get(`/api/v1/bookings/mine/${other}`)
      .set('Cookie', renter.cookie)
      .expect(200);
    expect(shown.body.declineComment).toBe('Véhicule en révision.');
    expect(sms.sent).toEqual([]);
  });

  it('refuse de répondre à une demande expirée, retirée ou déjà traitée', async () => {
    const expired = await requestBooking(renter.cookie);
    await prisma.booking.update({
      where: { id: expired },
      data: { respondBy: new Date(Date.now() + 1), createdAt: new Date(Date.now() - 10) },
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect((await accept(expired).expect(409)).body.message).toBe('Cette demande a expiré.');
    await decline(expired, { reason: 'OTHER' }).expect(409);

    const cancelled = await requestBooking(renter.cookie, { from: 20, to: 26 });
    await prisma.booking.update({
      where: { id: cancelled },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancelledBy: 'RENTER',
        renterRefundAmount: 0,
        retainedAmount: 0,
        retainedCommissionAmount: 0,
      },
    });
    expect((await accept(cancelled).expect(409)).body.message).toBe(
      'Le locataire a retiré sa demande.',
    );

    const answered = await requestBooking(renter.cookie, { from: 30, to: 36 });
    await accept(answered).expect(200);
    expect((await accept(answered).expect(409)).body.message).toBe(
      'Cette demande a déjà reçu une réponse.',
    );
    await decline(answered, { reason: 'OTHER' }).expect(409);
  });

  it('refuse d’accepter quand l’annonce n’est plus en ligne', async () => {
    const id = await requestBooking(renter.cookie);
    await prisma.vehicle.update({
      where: { id: vehicleId },
      data: { status: 'SUSPENDED', suspendedAt: new Date(), suspensionReason: 'Assurance expirée' },
    });
    await accept(id).expect(409);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).status).toBe('PENDING');
  });

  it('protège les dates acceptées dans le calendrier du propriétaire', async () => {
    const id = await requestBooking(renter.cookie);
    await accept(id).expect(200);
    await http()
      .post(`/api/v1/vehicles/${vehicleId}/unavailabilities`)
      .set('Cookie', owner.cookie)
      .send({ startsOn: inDays(14), endsOn: inDays(18) })
      .expect(409);
    const periods = await http()
      .get(`/api/v1/vehicles/${vehicleId}/unavailabilities`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(periods.body).toMatchObject([
      { startsOn: inDays(10), endsOn: inDays(16), bookingId: id },
    ]);
    const removed = await http()
      .delete(`/api/v1/vehicles/${vehicleId}/unavailabilities/${periods.body[0].id}`)
      .set('Cookie', owner.cookie)
      .expect(409);
    expect(removed.body.message).toBe(
      'Ces dates sont réservées : annulez la réservation pour les libérer.',
    );
  });

  it('réserve la réponse au titulaire et aux gérants de l’agence', async () => {
    const manager = await createUser(app);
    const outsider = await createUser(app, { roles: ['RENTER', 'OWNER'] });
    const agency = await prisma.agency.create({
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
    });
    const otherAgency = await prisma.agency.create({
      data: {
        name: 'Autre agence',
        phone: '+2290196000002',
        city: 'Cotonou',
        status: 'VERIFIED',
        createdById: outsider.user.id,
        members: { create: [{ userId: outsider.user.id, role: 'OWNER' }] },
      },
    });
    const agencyVehicle = await publishedVehicle(app, { ownerUserId: null, agencyId: agency.id });
    const first = await requestBooking(renter.cookie, { vehicle: agencyVehicle });
    const second = await requestBooking(renter.cookie, {
      vehicle: agencyVehicle,
      from: 20,
      to: 26,
    });

    for (const cookie of [outsider.cookie, renter.cookie]) {
      await http().get(`/api/v1/bookings/received/${first}`).set('Cookie', cookie).expect(404);
      await accept(first, cookie).expect(404);
    }
    await http()
      .get(`/api/v1/bookings/received?agencyId=${otherAgency.id}`)
      .set('Cookie', manager.cookie)
      .expect(404);

    await accept(first, manager.cookie).expect(200);
    await prisma.agency.update({ where: { id: agency.id }, data: { status: 'SUSPENDED' } });
    await decline(second, { reason: 'OTHER' }, manager.cookie).expect(403);
    await http().get(`/api/v1/bookings/received/${second}`).set('Cookie', owner.cookie).expect(200);
  });

  it('liste les demandes reçues, les plus urgentes d’abord, avec le montant versé', async () => {
    const second = await verifiedRenter(app);
    const soon = await requestBooking(renter.cookie, { from: 30, to: 36 });
    const urgent = await requestBooking(second.cookie);
    await prisma.booking.update({
      where: { id: urgent },
      data: { respondBy: new Date(Date.now() + 3600 * 1000) },
    });
    const elsewhere = await publishedVehicle(app, {
      ownerUserId: (await createUser(app, { roles: ['RENTER', 'OWNER'] })).user.id,
    });
    await requestBooking(second.cookie, { vehicle: elsewhere });

    const page = await http()
      .get('/api/v1/bookings/received?status=PENDING')
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(page.body).toMatchObject({ page: 1, pageSize: 20, total: 2 });
    expect(page.body.data.map((b: { id: string }) => b.id)).toEqual([urgent, soon]);
    expect(page.body.data[0]).toMatchObject({
      renter: { firstName: 'Rodrigue', lastName: 'Agossou' },
      vehicle: { id: vehicleId, make: 'Toyota' },
      agency: null,
      totalAmount: 157_500,
    });

    const detail = await http()
      .get(`/api/v1/bookings/received/${soon}`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(detail.body).toMatchObject({
      status: 'PENDING',
      available: true,
      renter: {
        firstName: 'Rodrigue',
        lastName: 'Agossou',
        phoneVerified: true,
        identityVerified: true,
        driverLicenseVerified: true,
        completedRentals: 0,
      },
      price: {
        totalAmount: 157_500,
        depositAmount: 100_000,
        commissionRateBps: 1000,
        commissionAmount: 15_750,
        payoutAmount: 141_750,
      },
    });
    // Le numéro du locataire n'est donné qu'une fois la réservation payée.
    expect(detail.body.renter.phone).toBeNull();
    expect(detail.body.renter).not.toHaveProperty('email');
    await http().get('/api/v1/bookings/received').expect(401);
  });
});
