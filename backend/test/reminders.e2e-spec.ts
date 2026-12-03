import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { EmailSender } from '../src/email/email-sender.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { NotificationEmailQueue } from '../src/notifications/notification-email.queue.js';
import { UnsubscribeTokens } from '../src/notifications/unsubscribe-token.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { BookingRemindersService } from '../src/reminders/booking-reminders.service.js';
import { atLocalHour } from '../src/reminders/reminder-rules.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { addDays } from '../src/vehicles/rental-calendar.js';
import { day, inDays, publishedVehicle, randomPhone, verifiedRenter } from './support/bookings.js';
import { FakeEmailSender } from './support/fake-email.sender.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { resetState } from './support/reset.js';
import { agencyTeam } from './support/rentals.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

const HOUR = 3600 * 1000;
let referenceCounter = 0;

describe('Rappels et choix des e-mails (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let reminders: BookingRemindersService;
  let owner: Actor;
  let renter: Actor;
  let vehicleId: string;
  const mail = new FakeEmailSender();
  const sms = new FakeSmsSender();
  const http = () => request(app.getHttpServer());
  const titles = async (userId: string) =>
    (await prisma.notification.findMany({ where: { userId }, orderBy: { id: 'asc' } })).map(
      (notification) => notification.title,
    );

  // Réservation de 3 jours écrite en base, dans 3 jours par défaut.
  async function booking(patch: Partial<Prisma.BookingUncheckedCreateInput> = {}) {
    const startsOn = (patch.startsOn as Date | undefined) ?? day(inDays(3));
    const row = await prisma.booking.create({
      data: {
        reference: `DH-M${String(++referenceCounter).padStart(7, '0')}`,
        vehicleId,
        renterId: renter.user.id,
        ownerUserId: owner.user.id,
        status: 'PENDING',
        endsOn: addDays(startsOn, 2),
        days: 3,
        withDriver: false,
        dailyPrice: 25_000,
        baseAmount: 75_000,
        totalAmount: 75_000,
        depositAmount: 100_000,
        commissionRateBps: 1000,
        createdAt: new Date(Date.now() - 10 * HOUR),
        respondBy: new Date(Date.now() + 5 * HOUR),
        ...patch,
        startsOn,
      },
    });
    return row.id;
  }

  const paid = (paidAt = new Date(Date.now() - 2 * HOUR)) => ({
    status: 'CONFIRMED' as const,
    respondBy: new Date(Date.now() - 2 * HOUR),
    respondedAt: new Date(Date.now() - 9 * HOUR),
    payBy: new Date(Date.now() + 3 * HOUR),
    paidAt,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailSender)
      .useValue(mail)
      .overrideProvider(SmsSender)
      .useValue(sms)
      .compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
    reminders = app.get(BookingRemindersService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetState(app);
    owner = await createUser(app, {
      roles: ['RENTER', 'OWNER'],
      firstName: 'Koffi',
      lastName: 'Mensah',
      phone: randomPhone(),
    });
    renter = await verifiedRenter(app);
    vehicleId = await publishedVehicle(app, { ownerUserId: owner.user.id });
    mail.clear();
    sms.clear();
  });

  it('relance le loueur 6 h avant l’expiration d’une demande, une seule fois', async () => {
    const id = await booking();
    const declined = await booking({
      startsOn: day(inDays(10)),
      status: 'DECLINED',
      respondedAt: new Date(),
      declineReason: 'VEHICLE_UNAVAILABLE',
    });

    expect(await reminders.sweep()).toBe(1);
    expect(await reminders.sweep()).toBe(0);
    const [notification] = await prisma.notification.findMany({ where: { userId: owner.user.id } });
    expect(notification).toMatchObject({
      type: 'BOOKING_RESPONSE_REMINDER',
      title: 'Demande en attente : plus que 6 h pour répondre',
      link: `/compte/demandes/${id}`,
    });
    expect(notification!.body).toMatch(
      /^Rodrigue A\. attend votre réponse pour la Toyota RAV4 du /,
    );
    expect(await prisma.bookingReminder.count({ where: { bookingId: declined } })).toBe(0);
    expect(await titles(renter.user.id)).toEqual([]);
    expect(sms.sent).toHaveLength(0);
  });

  it('relance le locataire 3 h avant la fin du délai de paiement, sauf délai trop court', async () => {
    const accepted = {
      status: 'ACCEPTED' as const,
      respondBy: new Date(Date.now() - HOUR),
      respondedAt: new Date(Date.now() - 6 * HOUR),
      payBy: new Date(Date.now() + 2 * HOUR),
    };
    const id = await booking(accepted);
    await booking({
      ...accepted,
      startsOn: day(inDays(10)),
      respondedAt: new Date(Date.now() - 30 * 60 * 1000),
    });
    expect(await reminders.sweep()).toBe(1);
    const [notification] = await prisma.notification.findMany({
      where: { userId: renter.user.id },
    });
    expect(notification).toMatchObject({
      type: 'PAYMENT_REMINDER',
      link: `/compte/reservations/${id}`,
    });
    expect(notification!.title).toMatch(/^Paiement attendu avant \d{1,2}:\d{2}$/);
  });

  it('prévient les deux parties la veille du départ à 18 h, chauffeur compris', async () => {
    const holder = await createUser(app, {
      roles: ['OWNER'],
      firstName: 'Afi',
      lastName: 'Dossou',
    });
    const { agency, manager, driver } = await agencyTeam(app, holder);
    const agencyVehicle = await publishedVehicle(app, { agencyId: agency.id, ownerUserId: null });
    const startsOn = day(inDays(3));
    const withDriver = {
      withDriver: true,
      driverDailyPrice: 10_000,
      driverAmount: 30_000,
      totalAmount: 105_000,
    };
    const id = await booking({
      ...paid(),
      ...withDriver,
      startsOn,
      vehicleId: agencyVehicle,
      ownerUserId: null,
      agencyId: agency.id,
    });
    const ownBooking = await booking({ ...paid(), startsOn });
    const eve = atLocalHour(addDays(startsOn, -1), 18);

    expect(await reminders.sweep(new Date(eve.getTime() - 60_000))).toBe(0);
    expect(await reminders.sweep(new Date(eve.getTime() + 60_000))).toBe(2);
    expect(await titles(renter.user.id)).toEqual([
      'Votre location commence demain',
      'Votre location commence demain',
    ]);
    const [forHolder] = await prisma.notification.findMany({ where: { userId: holder.user.id } });
    expect(forHolder).toMatchObject({
      title: 'Remise du véhicule demain',
      link: `/compte/demandes/${id}/etat-des-lieux/depart`,
    });
    expect(forHolder!.body).toContain('Aucun chauffeur affecté');
    expect(await titles(manager.user.id)).toEqual(['Remise du véhicule demain']);
    expect(await titles(driver.user.id)).toEqual([]);
    expect(await prisma.bookingReminder.count({ where: { bookingId: ownBooking } })).toBe(1);

    // Avec un chauffeur affecté : il est prévenu, et l'alerte disparaît.
    const second = await booking({
      ...paid(),
      ...withDriver,
      startsOn: addDays(startsOn, 5),
      vehicleId: agencyVehicle,
      ownerUserId: null,
      agencyId: agency.id,
      driverId: driver.user.id,
    });
    const eve2 = atLocalHour(addDays(startsOn, 4), 18);
    expect(await reminders.sweep(new Date(eve2.getTime() + 60_000))).toBe(1);
    const [forDriver] = await prisma.notification.findMany({ where: { userId: driver.user.id } });
    expect(forDriver).toMatchObject({
      title: 'Remise du véhicule demain',
      link: `/compte/missions/${second}`,
    });
    const holderSecond = await prisma.notification.findFirstOrThrow({
      where: { userId: holder.user.id, link: { contains: second } },
    });
    expect(holderSecond.body).not.toContain('Aucun chauffeur');
  });

  it('ne rappelle pas le départ d’une réservation payée après 18 h la veille', async () => {
    const startsOn = day(inDays(3));
    const eve = atLocalHour(addDays(startsOn, -1), 18);
    await booking({ ...paid(new Date(eve.getTime() + HOUR)), startsOn });
    expect(await reminders.sweep(new Date(eve.getTime() + 2 * HOUR))).toBe(0);
  });

  it('prévient du retour le dernier jour à 8 h', async () => {
    const startsOn = day(inDays(-1));
    const id = await booking({
      ...paid(new Date(Date.now() - 30 * HOUR)),
      createdAt: new Date(Date.now() - 50 * HOUR),
      respondBy: new Date(Date.now() - 40 * HOUR),
      respondedAt: new Date(Date.now() - 45 * HOUR),
      payBy: new Date(Date.now() - 20 * HOUR),
      status: 'IN_PROGRESS',
      startedAt: new Date(Date.now() - 20 * HOUR),
      startsOn,
    });
    const lastDay = addDays(startsOn, 2);
    const morning = atLocalHour(lastDay, 8);
    expect(await reminders.sweep(new Date(morning.getTime() + 60_000))).toBe(1);
    expect(await titles(renter.user.id)).toEqual(['Dernier jour de location']);
    const [forOwner] = await prisma.notification.findMany({ where: { userId: owner.user.id } });
    expect(forOwner).toMatchObject({
      type: 'RETURN_REMINDER',
      link: `/compte/demandes/${id}/etat-des-lieux/retour`,
    });
  });

  it('envoie un e-mail mis en forme, avec un lien de désinscription pour les rappels', async () => {
    const notification = await prisma.notification.create({
      data: {
        userId: renter.user.id,
        type: 'PAYMENT_REMINDER',
        title: 'Paiement attendu avant 18:00',
        body: 'Payez <vite> votre réservation.',
        link: '/compte/reservations/abc',
      },
    });
    const queue = app.get(NotificationEmailQueue);
    const front = app.get(ConfigService).getOrThrow<string>('FRONTEND_URL');
    await queue.deliver({ notificationId: notification.id });
    const [email] = mail.sent;
    expect(email).toMatchObject({ to: renter.user.email, subject: 'Paiement attendu avant 18:00' });
    expect(email!.text).toContain('Bonjour Rodrigue,');
    expect(email!.text).toContain(`${front}/compte/reservations/abc`);
    expect(email!.html).toContain('Payez &lt;vite&gt; votre réservation.');
    expect(email!.html).toContain(`href="${front}/compte/reservations/abc"`);
    const token = app.get(UnsubscribeTokens).sign(renter.user.id, 'REMINDERS');
    expect(email!.html).toContain(`/desinscription?jeton=${token}`);
    expect(email!.headers?.['List-Unsubscribe']).toBe(`<${front}/desinscription?jeton=${token}>`);
    expect(email!.text).not.toContain(renter.user.email);

    // Famille toujours envoyée : pas de lien de désinscription.
    const paidNotice = await prisma.notification.create({
      data: {
        userId: renter.user.id,
        type: 'BOOKING_PAID',
        title: 'Réservation confirmée',
        body: '…',
      },
    });
    await queue.deliver({ notificationId: paidNotice.id });
    expect(mail.sent[1]!.html).not.toContain('desinscription');
    expect(mail.sent[1]!.headers).toBeUndefined();
  });

  it('laisse couper et rétablir les rappels et les avis depuis le compte', async () => {
    const path = '/api/v1/users/me/email-preferences';
    const initial = await http().get(path).set('Cookie', renter.cookie).expect(200);
    expect(
      initial.body.families.map(
        (family: { family: string; optional: boolean; enabled: boolean }) => [
          family.family,
          family.optional,
          family.enabled,
        ],
      ),
    ).toEqual([
      ['ACCOUNT', false, true],
      ['BOOKINGS', false, true],
      ['PAYMENTS', false, true],
      ['INSPECTIONS', false, true],
      ['REMINDERS', true, true],
      ['REVIEWS', true, true],
    ]);
    const off = await http()
      .put(`${path}/REMINDERS`)
      .set('Cookie', renter.cookie)
      .send({ enabled: false })
      .expect(200);
    expect(off.body.families[4]).toMatchObject({ family: 'REMINDERS', enabled: false });
    await http()
      .put(`${path}/PAYMENTS`)
      .set('Cookie', renter.cookie)
      .send({ enabled: false })
      .expect(400);
    await http()
      .put(`${path}/SMS`)
      .set('Cookie', renter.cookie)
      .send({ enabled: false })
      .expect(400);
    await http().get(path).expect(401);
    expect(
      await prisma.auditEvent.findFirst({ where: { action: 'email.preference.changed' } }),
    ).toMatchObject({
      actorId: renter.user.id,
      metadata: { family: 'REMINDERS', enabled: false, source: 'account' },
    });

    // Rappel coupé : la notification reste, l'e-mail ne part pas ; les autres e-mails partent.
    await booking({
      status: 'ACCEPTED',
      respondBy: new Date(Date.now() - HOUR),
      respondedAt: new Date(Date.now() - 6 * HOUR),
      payBy: new Date(Date.now() + 2 * HOUR),
    });
    await reminders.sweep();
    const reminder = await prisma.notification.findFirstOrThrow({
      where: { userId: renter.user.id, type: 'PAYMENT_REMINDER' },
    });
    const queue = app.get(NotificationEmailQueue);
    mail.clear();
    await queue.deliver({ notificationId: reminder.id });
    expect(mail.sent).toHaveLength(0);

    await http()
      .put(`${path}/REMINDERS`)
      .set('Cookie', renter.cookie)
      .send({ enabled: true })
      .expect(200);
    await queue.deliver({ notificationId: reminder.id });
    expect(mail.sent).toHaveLength(1);
  });

  it('désinscrit par le lien signé, sans session, et refuse un lien modifié', async () => {
    const tokens = app.get(UnsubscribeTokens);
    const token = tokens.sign(renter.user.id, 'REVIEWS');
    const path = '/api/v1/email-preferences/unsubscribe';

    const read = await http().get(path).query({ token }).expect(200);
    expect(read.body).toEqual({ family: 'REVIEWS', label: 'Avis', enabled: true });
    const off = await http().post(path).send({ token }).expect(200);
    expect(off.body.enabled).toBe(false);
    expect(await prisma.emailOptOut.count({ where: { userId: renter.user.id } })).toBe(1);
    const again = await http().post(path).send({ token, enabled: true }).expect(200);
    expect(again.body.enabled).toBe(true);
    expect(
      await prisma.auditEvent.findMany({
        where: { action: 'email.preference.changed' },
        select: { actorId: true, metadata: true },
      }),
    ).toEqual([
      { actorId: null, metadata: { family: 'REVIEWS', enabled: false, source: 'link' } },
      { actorId: null, metadata: { family: 'REVIEWS', enabled: true, source: 'link' } },
    ]);

    const other = tokens.sign(owner.user.id, 'REVIEWS');
    const forged = [
      token.replace('REVIEWS', 'REMINDERS'),
      `${owner.user.id}${token.slice(renter.user.id.length)}`,
      `${token.slice(0, -2)}xx`,
      other.split('.').slice(0, 2).join('.'),
      'n-importe-quoi',
    ];
    for (const bad of forged) {
      const res = await http().post(path).send({ token: bad });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Lien invalide.');
    }
    expect(await prisma.emailOptOut.count()).toBe(0);
  });
});
