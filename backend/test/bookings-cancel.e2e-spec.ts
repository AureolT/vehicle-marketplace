import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { BookingExpiryService } from '../src/bookings/booking-expiry.service.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { day, inDays, publishedVehicle, verifiedRenter } from './support/bookings.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

describe('Annulation d’une réservation (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let owner: Actor;
  let renter: Actor;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());
  const sms = new FakeSmsSender();

  // 7 jours à 25 000 FCFA avec 10 % à la semaine : 157 500 FCFA, caution 100 000 FCFA.
  const requestBooking = async (from = 10, cookie = renter.cookie) => {
    const res = await http()
      .post('/api/v1/bookings')
      .set('Cookie', cookie)
      .send({
        vehicleId,
        startsOn: inDays(from),
        endsOn: inDays(from + 6),
        expectedTotalAmount: 157_500,
      })
      .expect(201);
    return res.body.id as string;
  };
  const accept = (id: string) =>
    http().post(`/api/v1/bookings/received/${id}/accept`).set('Cookie', owner.cookie);
  // Le paiement arrive en phase 6 : la réservation est marquée payée directement en base.
  const paidBooking = async (from = 10) => {
    const id = await requestBooking(from);
    await accept(id).expect(200);
    await prisma.booking.update({ where: { id }, data: { status: 'CONFIRMED' } });
    return id;
  };
  const renterCancel = (id: string, body: object = {}, cookie = renter.cookie) =>
    http().post(`/api/v1/bookings/mine/${id}/cancel`).set('Cookie', cookie).send(body);
  const ownerCancel = (id: string, body: object, cookie = owner.cookie) =>
    http().post(`/api/v1/bookings/received/${id}/cancel`).set('Cookie', cookie).send(body);
  const preview = (id: string) =>
    http().get(`/api/v1/bookings/mine/${id}/cancellation`).set('Cookie', renter.cookie);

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
    owner = await createUser(app, { roles: ['RENTER', 'OWNER'], firstName: 'Koffi' });
    renter = await verifiedRenter(app);
    vehicleId = await publishedVehicle(app, { ownerUserId: owner.user.id });
    sms.clear();
  });

  // Les deux parties sont prévenues dans l'application et par e-mail, jamais par SMS (CU-RES-03).
  afterEach(() => {
    expect(sms.sent).toEqual([]);
  });

  it('laisse le locataire retirer une demande en attente, sans frais', async () => {
    const id = await requestBooking();
    const res = await renterCancel(id, {
      reason: 'PLANS_CHANGED',
      comment: 'Voyage reporté',
    }).expect(200);

    expect(res.body).toMatchObject({
      status: 'CANCELLED',
      cancellation: {
        cancelledBy: 'RENTER',
        reason: 'PLANS_CHANGED',
        renterRefundAmount: 0,
        retainedAmount: 0,
      },
    });
    const notices = await prisma.notification.findMany({
      where: { type: 'BOOKING_CANCELLED' },
      select: { userId: true, title: true, body: true },
    });
    expect(notices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: owner.user.id, title: 'Demande retirée' }),
        expect.objectContaining({ userId: renter.user.id, title: 'Annulation confirmée' }),
      ]),
    );
    expect(notices.find((n) => n.userId === owner.user.id)!.body).toContain(
      'Motif : changement de programme.',
    );
    expect(notices.find((n) => n.userId === renter.user.id)!.body).toContain(
      'Aucun montant n’a été prélevé.',
    );
    expect(
      await prisma.bookingEvent.count({
        where: {
          bookingId: id,
          fromStatus: 'PENDING',
          toStatus: 'CANCELLED',
          actorId: renter.user.id,
        },
      }),
    ).toBe(1);
    const audit = await prisma.auditEvent.findFirstOrThrow({
      where: { action: 'booking.cancelled', targetId: id },
    });
    expect(audit).toMatchObject({
      actorId: renter.user.id,
      metadata: { by: 'RENTER', renterRefundAmount: 0 },
    });
  });

  it('libère les dates quand le locataire annule une réservation acceptée', async () => {
    const id = await requestBooking();
    await accept(id).expect(200);
    await renterCancel(id).expect(200);

    expect(await prisma.vehicleUnavailability.count()).toBe(0);
    const listing = await http()
      .get(`/api/v1/listings/${vehicleId}?startsOn=${inDays(10)}&endsOn=${inDays(16)}`)
      .expect(200);
    expect(listing.body.available).toBe(true);
    const other = await verifiedRenter(app);
    await requestBooking(10, other.cookie);
  });

  it('rembourse tout une réservation payée annulée plus de 48 h avant le départ', async () => {
    const id = await paidBooking();
    const before = await preview(id).expect(200);
    expect(before.body).toMatchObject({
      cancellable: true,
      problem: null,
      paid: true,
      late: false,
      renterRefundAmount: 257_500,
      retainedAmount: 0,
    });

    const res = await renterCancel(id).expect(200);
    expect(res.body.cancellation).toMatchObject({ renterRefundAmount: 257_500, retainedAmount: 0 });
    const receipt = await prisma.notification.findFirstOrThrow({
      where: { userId: renter.user.id, type: 'BOOKING_CANCELLED' },
    });
    expect(receipt.body).toMatch(/257\s500 FCFA vous seront remboursés/);
  });

  it('retient 50 % du prix moins de 48 h avant le départ et en verse la part au loueur', async () => {
    const id = await paidBooking(1);
    expect((await preview(id).expect(200)).body).toMatchObject({
      late: true,
      renterRefundAmount: 178_750,
      retainedAmount: 78_750,
      retainedCommissionAmount: 7_875,
    });

    await renterCancel(id).expect(200);
    const stored = await prisma.booking.findUniqueOrThrow({ where: { id } });
    expect(stored).toMatchObject({
      status: 'CANCELLED',
      renterRefundAmount: 178_750,
      retainedAmount: 78_750,
      retainedCommissionAmount: 7_875,
    });
    const detail = await http()
      .get(`/api/v1/bookings/received/${id}`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(detail.body.cancellation).toMatchObject({
      cancelledBy: 'RENTER',
      retainedAmount: 78_750,
      retainedCommissionAmount: 7_875,
      payoutAmount: 70_875,
    });
    const notice = await prisma.notification.findFirstOrThrow({
      where: { userId: owner.user.id, type: 'BOOKING_CANCELLED' },
    });
    expect(notice.body).toMatch(/Annulation tardive : 70\s875 FCFA vous seront versés\./);
  });

  it('exige un motif quand le loueur annule et rembourse tout le locataire', async () => {
    const pending = await requestBooking();
    expect((await ownerCancel(pending, { reason: 'OTHER' }).expect(409)).body.message).toBe(
      'Cette demande n’a pas encore été acceptée : refusez-la plutôt que de l’annuler.',
    );

    const id = await paidBooking(30);
    await ownerCancel(id, {}).expect(400);
    const res = await ownerCancel(id, {
      reason: 'BREAKDOWN_OR_ACCIDENT',
      comment: 'Moteur',
    }).expect(200);
    expect(res.body.cancellation).toMatchObject({
      cancelledBy: 'OWNER',
      reason: 'BREAKDOWN_OR_ACCIDENT',
      renterRefundAmount: 257_500,
      retainedAmount: 0,
      payoutAmount: 0,
    });
    const notice = await prisma.notification.findFirstOrThrow({
      where: { userId: renter.user.id, type: 'BOOKING_CANCELLED' },
    });
    expect(notice.title).toBe('Réservation annulée par le loueur');
    expect(notice.body).toContain('Motif : panne ou accident.');
    expect(notice.body).not.toContain('Moteur');
    expect(await prisma.vehicleUnavailability.count({ where: { bookingId: id } })).toBe(0);
    const mine = await http().get(`/api/v1/bookings/mine/${id}`).set('Cookie', renter.cookie);
    expect(mine.body.cancellation).toMatchObject({
      cancelledBy: 'OWNER',
      renterRefundAmount: 257_500,
    });
  });

  it('refuse l’annulation après le départ ou d’une réservation déjà terminée', async () => {
    const id = await paidBooking();
    await prisma.$transaction([
      prisma.vehicleUnavailability.deleteMany({ where: { bookingId: id } }),
      prisma.booking.update({
        where: { id },
        data: {
          startsOn: day(inDays(-1)),
          endsOn: day(inDays(5)),
          createdAt: new Date(Date.now() - 72 * 3600_000),
        },
      }),
    ]);
    expect((await preview(id).expect(200)).body).toMatchObject({
      cancellable: false,
      renterRefundAmount: 0,
    });
    expect((await renterCancel(id).expect(409)).body.message).toMatch(/^Le départ est passé/);
    await ownerCancel(id, { reason: 'OTHER' }).expect(409);

    const declined = await requestBooking(30);
    await http()
      .post(`/api/v1/bookings/received/${declined}/decline`)
      .set('Cookie', owner.cookie)
      .send({ reason: 'OTHER' })
      .expect(200);
    expect((await renterCancel(declined).expect(409)).body.message).toBe(
      'Cette réservation n’est plus active.',
    );
  });

  it('n’annule qu’une fois, même en cas de double envoi', async () => {
    const id = await paidBooking();
    const results = await Promise.all([renterCancel(id), renterCancel(id)]);
    expect(results.map((res) => res.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect((await renterCancel(id).expect(409)).body.message).toBe(
      'Cette réservation est déjà annulée.',
    );
    expect(await prisma.auditEvent.count({ where: { action: 'booking.cancelled' } })).toBe(1);
    expect(
      await prisma.bookingEvent.count({ where: { bookingId: id, toStatus: 'CANCELLED' } }),
    ).toBe(1);
    expect(
      await app.get(BookingExpiryService).expire(id, new Date(Date.now() + 48 * 3600_000)),
    ).toBe(false);
  });

  it('finit toujours annulée quand l’accord et le retrait se croisent', async () => {
    const id = await requestBooking();
    await Promise.all([accept(id), renterCancel(id)]);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).status).toBe('CANCELLED');
    expect(await prisma.vehicleUnavailability.count()).toBe(0);
  });

  it('réserve l’annulation aux parties de la réservation', async () => {
    const id = await paidBooking();
    const stranger = await createUser(app, { roles: ['RENTER', 'OWNER'] });
    await renterCancel(id, {}, stranger.cookie).expect(404);
    await ownerCancel(id, { reason: 'OTHER' }, stranger.cookie).expect(404);
    await ownerCancel(id, { reason: 'OTHER' }, renter.cookie).expect(404);
    await renterCancel(id, {}, owner.cookie).expect(404);
    await http()
      .get(`/api/v1/bookings/mine/${id}/cancellation`)
      .set('Cookie', stranger.cookie)
      .expect(404);
    await http().post(`/api/v1/bookings/mine/${id}/cancel`).send({}).expect(401);
  });

  it('prévient les autres gérants quand l’agence annule, et bloque une agence suspendue', async () => {
    const manager = await createUser(app);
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
    vehicleId = await publishedVehicle(app, { ownerUserId: null, agencyId: agency.id });
    const first = await requestBooking();
    await accept(first).expect(200);
    await ownerCancel(first, { reason: 'VEHICLE_UNAVAILABLE' }, manager.cookie).expect(200);
    const colleagues = await prisma.notification.findMany({
      where: { type: 'BOOKING_CANCELLED', userId: { not: renter.user.id } },
      select: { userId: true, body: true },
    });
    expect(colleagues).toEqual([
      expect.objectContaining({
        userId: owner.user.id,
        body: expect.stringContaining('annulée par l’agence'),
      }),
    ]);

    const second = await requestBooking(30);
    await accept(second).expect(200);
    await prisma.agency.update({ where: { id: agency.id }, data: { status: 'SUSPENDED' } });
    await ownerCancel(second, { reason: 'OTHER' }).expect(403);
  });
});
