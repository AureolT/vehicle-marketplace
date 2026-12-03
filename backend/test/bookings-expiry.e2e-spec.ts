import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import {
  BOOKING_EXPIRY_QUEUE,
  BookingExpiryScheduler,
} from '../src/bookings/booking-expiry.scheduler.js';
import { BookingExpiryService } from '../src/bookings/booking-expiry.service.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { inDays, publishedVehicle, verifiedRenter } from './support/bookings.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

const HOUR = 3600 * 1000;

describe('Expiration des réservations (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let expiries: BookingExpiryService;
  let queue: Queue;
  let owner: Actor;
  let renter: Actor;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());
  const sms = new FakeSmsSender();

  const requestBooking = async (cookie = renter.cookie, vehicle = vehicleId, from = 10) => {
    const res = await http()
      .post('/api/v1/bookings')
      .set('Cookie', cookie)
      .send({
        vehicleId: vehicle,
        startsOn: inDays(from),
        endsOn: inDays(from + 6),
        expectedTotalAmount: 157_500,
      })
      .expect(201);
    return res.body as { id: string; respondBy: string };
  };

  const accept = async (id: string) => {
    const res = await http()
      .post(`/api/v1/bookings/received/${id}/accept`)
      .set('Cookie', owner.cookie)
      .expect(200);
    return res.body as { payBy: string };
  };

  // Recule l'échéance dans le passé (la création aussi, pour respecter respond_by > created_at).
  const makeOverdue = (id: string, field: 'respondBy' | 'payBy') =>
    prisma.booking.update({
      where: { id },
      data: { [field]: new Date(Date.now() - 60_000), createdAt: new Date(Date.now() - 30 * HOUR) },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SmsSender)
      .useValue(sms)
      .compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
    expiries = app.get(BookingExpiryService);
    queue = new Queue(BOOKING_EXPIRY_QUEUE, {
      connection: new Redis(app.get(ConfigService).getOrThrow<string>('REDIS_URL'), {
        maxRetriesPerRequest: null,
      }),
    });
  });

  afterAll(async () => {
    await queue.close();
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

  it('fait expirer une demande sans réponse et prévient les deux parties', async () => {
    const { id } = await requestBooking();
    await makeOverdue(id, 'respondBy');

    expect(await expiries.expire(id)).toBe(true);

    const booking = await prisma.booking.findUniqueOrThrow({ where: { id } });
    expect(booking.status).toBe('EXPIRED');
    expect(booking.expiredAt).not.toBeNull();
    expect(
      await prisma.bookingEvent.count({
        where: { bookingId: id, fromStatus: 'PENDING', toStatus: 'EXPIRED', actorId: null },
      }),
    ).toBe(1);
    const notifications = await prisma.notification.findMany({
      where: { type: 'BOOKING_EXPIRED' },
      select: { userId: true, title: true, body: true, link: true },
    });
    expect(notifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: renter.user.id,
          title: 'Demande expirée',
          link: `/compte/reservations/${id}`,
        }),
        expect.objectContaining({
          userId: owner.user.id,
          title: 'Demande expirée',
          link: `/compte/demandes/${id}`,
        }),
      ]),
    );
    expect(notifications.find((n) => n.userId === renter.user.id)!.body).toContain(
      'Koffi H. n’a pas répondu à temps',
    );
    const audit = await prisma.auditEvent.findFirstOrThrow({
      where: { action: 'booking.expired', targetId: id },
    });
    expect(audit).toMatchObject({ actorId: null, metadata: { stage: 'response' } });

    const mine = await http().get(`/api/v1/bookings/mine/${id}`).set('Cookie', renter.cookie);
    expect(mine.body.status).toBe('EXPIRED');
  });

  it('fait expirer une réservation acceptée non payée et libère ses dates', async () => {
    const { id } = await requestBooking();
    await accept(id);
    await makeOverdue(id, 'payBy');

    expect(await expiries.expire(id)).toBe(true);

    expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).status).toBe('EXPIRED');
    expect(await prisma.vehicleUnavailability.count({ where: { bookingId: id } })).toBe(0);
    const listing = await http()
      .get(`/api/v1/listings/${vehicleId}?startsOn=${inDays(10)}&endsOn=${inDays(16)}`)
      .expect(200);
    expect(listing.body.available).toBe(true);
    const renterNotice = await prisma.notification.findFirstOrThrow({
      where: { userId: renter.user.id, type: 'BOOKING_EXPIRED' },
    });
    expect(renterNotice.title).toBe('Réservation expirée');
    expect(
      await prisma.auditEvent.count({
        where: {
          action: 'booking.expired',
          targetId: id,
          metadata: { equals: { stage: 'payment' } },
        },
      }),
    ).toBe(1);

    const other = await verifiedRenter(app);
    await requestBooking(other.cookie);
  });

  it('ne touche ni une échéance à venir ni une demande déjà traitée', async () => {
    const pending = await requestBooking();
    expect(await expiries.expire(pending.id)).toBe(false);

    const declined = await requestBooking(renter.cookie, vehicleId, 30);
    await http()
      .post(`/api/v1/bookings/received/${declined.id}/decline`)
      .set('Cookie', owner.cookie)
      .send({ reason: 'OTHER' })
      .expect(200);
    await prisma.booking.update({
      where: { id: declined.id },
      data: {
        respondBy: new Date(Date.now() - 60_000),
        createdAt: new Date(Date.now() - 30 * HOUR),
      },
    });
    expect(await expiries.expire(declined.id)).toBe(false);

    const accepted = await requestBooking(renter.cookie, vehicleId, 50);
    await accept(accepted.id);
    await makeOverdue(accepted.id, 'respondBy');
    expect(await expiries.expire(accepted.id)).toBe(false);

    const statuses = await prisma.booking.findMany({ select: { id: true, status: true } });
    expect(statuses).toHaveLength(3);
    expect(statuses).toEqual(
      expect.arrayContaining([
        { id: pending.id, status: 'PENDING' },
        { id: declined.id, status: 'DECLINED' },
        { id: accepted.id, status: 'ACCEPTED' },
      ]),
    );
  });

  it('ne traite une échéance qu’une fois, même reçue plusieurs fois', async () => {
    const { id } = await requestBooking();
    await makeOverdue(id, 'respondBy');

    const results = await Promise.all([expiries.expire(id), expiries.expire(id), expiries.run()]);
    expect(results.filter((result) => result === true || result === 1)).toHaveLength(1);
    expect(await expiries.expire(id)).toBe(false);
    expect(await expiries.run()).toBe(0);
    expect(await prisma.bookingEvent.count({ where: { bookingId: id, toStatus: 'EXPIRED' } })).toBe(
      1,
    );
    expect(await prisma.notification.count({ where: { type: 'BOOKING_EXPIRED' } })).toBe(2);
    expect(await prisma.auditEvent.count({ where: { action: 'booking.expired' } })).toBe(1);
  });

  it('rattrape toutes les échéances manquées et prévient les gérants de l’agence', async () => {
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
    const agencyVehicle = await publishedVehicle(app, { ownerUserId: null, agencyId: agency.id });
    const first = await requestBooking(renter.cookie, agencyVehicle);
    const second = await requestBooking(renter.cookie, vehicleId);
    const notDue = await requestBooking(renter.cookie, vehicleId, 30);
    await makeOverdue(first.id, 'respondBy');
    await makeOverdue(second.id, 'respondBy');

    expect(await expiries.run()).toBe(2);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: notDue.id } })).status).toBe(
      'PENDING',
    );
    const notified = await prisma.notification.findMany({
      where: { type: 'BOOKING_EXPIRED', link: `/compte/demandes/${first.id}` },
      select: { userId: true },
    });
    expect(notified.map(({ userId }) => userId).sort()).toEqual(
      [owner.user.id, manager.user.id].sort(),
    );
  });

  it('ne compte plus les demandes périmées dans la limite du locataire', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      ids.push(
        (
          await requestBooking(
            renter.cookie,
            await publishedVehicle(app, { ownerUserId: owner.user.id }),
          )
        ).id,
      );
    }
    await http()
      .post('/api/v1/bookings')
      .set('Cookie', renter.cookie)
      .send({ vehicleId, startsOn: inDays(10), endsOn: inDays(16), expectedTotalAmount: 157_500 })
      .expect(429);

    await makeOverdue(ids[0]!, 'respondBy');
    await requestBooking(renter.cookie, vehicleId);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: ids[0]! } })).status).toBe(
      'EXPIRED',
    );
  });

  it('programme l’échéance de réponse puis celle du paiement dans la file', async () => {
    const booking = await requestBooking();
    const responseJob = await queue.getJob(
      `booking-${booking.id}-${new Date(booking.respondBy).getTime()}`,
    );
    expect(responseJob?.data).toEqual({ bookingId: booking.id });
    expect(responseJob!.opts.delay).toBeGreaterThan(23 * HOUR);

    const { payBy } = await accept(booking.id);
    const paymentJob = await queue.getJob(`booking-${booking.id}-${new Date(payBy).getTime()}`);
    expect(paymentJob?.data).toEqual({ bookingId: booking.id });
    expect(paymentJob!.opts.delay).toBeGreaterThan(11 * HOUR);
  });

  it('exécute l’expiration programmée à l’heure prévue', async () => {
    const { id } = await requestBooking();
    const at = new Date(Date.now() + 1000);
    await prisma.booking.update({
      where: { id },
      data: { respondBy: at, createdAt: new Date(Date.now() - HOUR) },
    });
    await app.get(BookingExpiryScheduler).schedule(id, at);

    let status = 'PENDING';
    for (let attempt = 0; attempt < 40 && status === 'PENDING'; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      status = (await prisma.booking.findUniqueOrThrow({ where: { id } })).status;
    }
    expect(status).toBe('EXPIRED');
  });
});
