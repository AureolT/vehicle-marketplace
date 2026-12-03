import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { MockInstance } from 'vitest';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { BookingExpiryService } from '../src/bookings/booking-expiry.service.js';
import { configureApp } from '../src/configure-app.js';
import { PaymentJobs } from '../src/payments/payment-jobs.js';
import { PaymentProvider, PaymentProviderError } from '../src/payments/payment-provider.js';
import { PaymentsService } from '../src/payments/payments.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { inDays, publishedVehicle, randomPhone, verifiedRenter } from './support/bookings.js';
import { FakePaymentProvider } from './support/fake-payment.provider.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

describe('Paiement d’une réservation acceptée (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let payments: PaymentsService;
  let jobs: PaymentJobs;
  let addJob: MockInstance<PaymentJobs['add']>;
  let owner: Actor;
  let renter: Actor;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());
  const sms = new FakeSmsSender();
  const provider = new FakePaymentProvider();

  // 7 jours à 25 000 FCFA avec 10 % à la semaine : 157 500 FCFA, plus 100 000 FCFA de caution.
  const acceptedBooking = async (from = 10) => {
    const res = await http()
      .post('/api/v1/bookings')
      .set('Cookie', renter.cookie)
      .send({
        vehicleId,
        startsOn: inDays(from),
        endsOn: inDays(from + 6),
        expectedTotalAmount: 157_500,
      })
      .expect(201);
    const id = res.body.id as string;
    await http()
      .post(`/api/v1/bookings/received/${id}/accept`)
      .set('Cookie', owner.cookie)
      .expect(200);
    return id;
  };
  const pay = (id: string, body: object = mobileMoney(), cookie = renter.cookie) =>
    http().post(`/api/v1/bookings/mine/${id}/payments`).set('Cookie', cookie).send(body);
  const status = (id: string, paymentId: string, cookie = renter.cookie) =>
    http().get(`/api/v1/bookings/mine/${id}/payments/${paymentId}`).set('Cookie', cookie);
  const options = (id: string, cookie = renter.cookie) =>
    http().get(`/api/v1/bookings/mine/${id}/payment`).set('Cookie', cookie);
  const mobileMoney = (phone?: string) => ({
    method: 'MOBILE_MONEY',
    network: 'MTN',
    phone: phone ?? renter.user.phone,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SmsSender)
      .useValue(sms)
      .overrideProvider(PaymentProvider)
      .useValue(provider)
      .compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
    payments = app.get(PaymentsService);
    jobs = app.get(PaymentJobs);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetState(app);
    owner = await createUser(app, {
      roles: ['RENTER', 'OWNER'],
      firstName: 'Koffi',
      phone: randomPhone(),
    });
    renter = await verifiedRenter(app);
    vehicleId = await publishedVehicle(app, { ownerUserId: owner.user.id });
    sms.clear();
    provider.clear();
    vi.restoreAllMocks();
    // Les vérifications programmées sont déclenchées à la main dans ces tests.
    addJob = vi.spyOn(jobs, 'add').mockResolvedValue();
    Object.assign(payments.settings, { cardEnabled: false, paymentFeesPaidBy: 'PLATFORM' });
  });

  // Locataire et loueur sont prévenus dans l'application et par e-mail, jamais par SMS.
  afterEach(() => {
    expect(sms.sent).toEqual([]);
  });

  it('présente les montants et le numéro vérifié du compte', async () => {
    const id = await acceptedBooking();
    // Pas encore payée : ni plaque, ni numéro du locataire.
    const before = await http().get(`/api/v1/bookings/mine/${id}`).set('Cookie', renter.cookie);
    expect(before.body).toMatchObject({
      contactPhone: null,
      vehicle: { registrationNumber: null },
    });
    const received = await http()
      .get(`/api/v1/bookings/received/${id}`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(received.body.renter.phone).toBeNull();
    const res = await options(id).expect(200);
    expect(res.body).toMatchObject({
      payable: true,
      problem: null,
      bookingStatus: 'ACCEPTED',
      rentalAmount: 157_500,
      depositAmount: 100_000,
      // Réglage par défaut : la plateforme paie les frais Mobile Money.
      mobileMoney: { available: true, amount: 257_500, feeAmount: 0, maxAmount: 2_000_000 },
      card: { available: false, amount: 257_500, feeRateBps: { min: 350, max: 390 } },
      defaultPhone: renter.user.phone,
      current: null,
    });
  });

  it('confirme la réservation quand le paiement Mobile Money est reçu', async () => {
    const id = await acceptedBooking();
    const started = await pay(id).expect(201);
    expect(started.body).toMatchObject({
      method: 'MOBILE_MONEY',
      network: 'MTN',
      status: 'PENDING',
      amount: 257_500,
      feeAmount: 0,
      outcome: null,
    });
    expect(started.body.phone).toMatch(/^\+229 01 97 •• •• \d\d$/);
    const sent = provider.last();
    expect(sent.request).toMatchObject({
      network: 'MTN',
      phone: renter.user.phone,
      amount: 257_500,
    });
    expect(addJob).toHaveBeenCalledWith(
      'payment-check',
      { paymentId: started.body.id },
      expect.objectContaining({ delayMs: expect.any(Number) }),
    );

    // Une deuxième demande pendant l'attente rend la même tentative, au montant figé même si le
    // réglage des frais change entre-temps.
    Object.assign(payments.settings, { paymentFeesPaidBy: 'RENTER' });
    const again = await pay(id).expect(201);
    expect(again.body).toMatchObject({ id: started.body.id, amount: 257_500, feeAmount: 0 });
    expect(provider.count('payment')).toBe(1);
    expect((await options(id).expect(200)).body).toMatchObject({
      payable: false,
      current: { id: started.body.id, status: 'PENDING' },
    });

    provider.settle(sent.reference, 'SUCCEEDED');
    await payments.check(started.body.id);
    const done = await status(id, started.body.id).expect(200);
    expect(done.body).toMatchObject({ status: 'SUCCEEDED', outcome: 'CONFIRMED', failure: null });

    const booking = await http().get(`/api/v1/bookings/mine/${id}`).set('Cookie', renter.cookie);
    expect(booking.body).toMatchObject({ status: 'CONFIRMED', paidAt: expect.any(String) });
    // Une fois payée : plaque au locataire, numéro du locataire au loueur (CU-RES-01, CU-RES-02).
    expect(booking.body.vehicle.registrationNumber).toMatch(/^RB \d{4} BJ$/);
    expect(booking.body.contactPhone).toBe(owner.user.phone);
    const received = await http()
      .get(`/api/v1/bookings/received/${id}`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(received.body.renter.phone).toBe(renter.user.phone);
    expect(
      await prisma.bookingEvent.count({
        where: { bookingId: id, fromStatus: 'ACCEPTED', toStatus: 'CONFIRMED' },
      }),
    ).toBe(1);
    const ledger = await prisma.ledgerEntry.findMany({
      where: { bookingId: id },
      orderBy: { type: 'asc' },
      select: { type: true, amount: true },
    });
    expect(ledger).toEqual([
      { type: 'PAYMENT', amount: 257_500 },
      // 1,5 % de 257 500, arrondi au franc supérieur, payé par la plateforme.
      { type: 'PROVIDER_FEE', amount: 3_863 },
    ]);
    const notices = await prisma.notification.findMany({
      where: { type: 'BOOKING_PAID' },
      select: { userId: true, body: true },
    });
    expect(notices).toHaveLength(2);
    expect(notices.find((n) => n.userId === renter.user.id)!.body).toMatch(/257\s500 FCFA/);
    // Le loueur voit ce qu'il recevra : 157 500 − 10 % de commission.
    expect(notices.find((n) => n.userId === owner.user.id)!.body).toMatch(/141\s750 FCFA/);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'payment.succeeded', targetId: started.body.id },
      }),
    ).toBe(1);

    // Un message en double de l'agrégateur ne change rien.
    await jobs.run('provider-event', { kind: 'payment', reference: sent.reference });
    expect(await prisma.ledgerEntry.count({ where: { bookingId: id } })).toBe(2);
    await pay(id).expect(409, /déjà payée/);
  });

  it('suit l’état depuis la page d’attente et laisse réessayer après un échec', async () => {
    const id = await acceptedBooking();
    const first = await pay(id).expect(201);
    // Un message de l'agrégateur ne fait que déclencher une vérification : sans état confirmé par
    // l'agrégateur, rien ne change.
    await jobs.run('provider-event', { kind: 'payment', reference: provider.last().reference });
    expect(await prisma.payment.findUniqueOrThrow({ where: { id: first.body.id } })).toMatchObject({
      status: 'PENDING',
    });
    provider.settle(
      provider.last().reference,
      'FAILED',
      'LOW_BALANCE_OR_PAYEE_LIMIT_REACHED_OR_NOT_ALLOWED',
    );

    // La page d'attente interroge l'API, qui redemande l'état à l'agrégateur.
    const failed = await status(id, first.body.id).expect(200);
    expect(failed.body).toMatchObject({
      status: 'FAILED',
      failure: 'Solde insuffisant ou plafond atteint sur le compte qui paie.',
      outcome: null,
    });
    expect((await options(id).expect(200)).body).toMatchObject({
      payable: true,
      current: { id: first.body.id, status: 'FAILED' },
    });

    const second = await pay(id, mobileMoney()).expect(201);
    expect(second.body.id).not.toBe(first.body.id);
    expect(await prisma.payment.count({ where: { bookingId: id } })).toBe(2);
  });

  it('dit clairement quand le numéro est refusé ou l’agrégateur indisponible', async () => {
    const id = await acceptedBooking();
    provider.nextError = new PaymentProviderError('INVALID_PHONE', 'Numéro invalide');
    await pay(id).expect(400, /PAYMENT_PHONE_REFUSED/);
    provider.nextError = new PaymentProviderError('UNAVAILABLE', 'Service indisponible');
    await pay(id).expect(503, /PAYMENT_PROVIDER_UNAVAILABLE/);
    const attempts = await prisma.payment.findMany({
      where: { bookingId: id },
      select: { status: true, failureReason: true },
      orderBy: { createdAt: 'asc' },
    });
    expect(attempts).toEqual([
      { status: 'FAILED', failureReason: 'INVALID_PHONE' },
      { status: 'FAILED', failureReason: 'PROVIDER_UNAVAILABLE' },
    ]);
    // Coupure réseau : la tentative reste en attente, elle sera revérifiée avec la même clé.
    provider.nextError = new Error('socket hang up');
    const lost = await pay(id).expect(201);
    expect(lost.body.status).toBe('PENDING');
    await payments.check(lost.body.id);
    expect(provider.count('payment')).toBe(1);
    expect(await prisma.payment.findUniqueOrThrow({ where: { id: lost.body.id } })).toMatchObject({
      providerReference: provider.last().reference,
      status: 'PENDING',
    });
  });

  it('lance un paiement par carte quand il est activé', async () => {
    const id = await acceptedBooking();
    await pay(id, { method: 'CARD' }).expect(422, /PAYMENT_METHOD_UNAVAILABLE/);
    Object.assign(payments.settings, { cardEnabled: true });
    const res = await pay(id, { method: 'CARD' }).expect(201);
    expect(res.body).toMatchObject({
      method: 'CARD',
      network: null,
      phone: null,
      amount: 257_500,
      paymentUrl: `https://pay.example.test/${provider.last().reference}`,
    });
    expect(provider.last().request).toMatchObject({
      returnUrl: expect.stringContaining(
        `/compte/reservations/${id}/paiement?tentative=${res.body.id}`,
      ),
    });
  });

  it('refuse de payer hors délai, une demande non acceptée ou la réservation d’un autre', async () => {
    const id = await acceptedBooking();
    const stranger = await verifiedRenter(app);
    await pay(id, mobileMoney(), stranger.cookie).expect(404);
    await options(id, stranger.cookie).expect(404);
    await options(id, owner.cookie).expect(404);

    await prisma.booking.update({ where: { id }, data: { payBy: new Date(Date.now() - 1000) } });
    await pay(id).expect(409, /PAYMENT_DEADLINE_PASSED/);
    expect((await options(id).expect(200)).body).toMatchObject({
      payable: false,
      problem: 'Le délai de paiement est passé.',
    });

    const pending = await http()
      .post('/api/v1/bookings')
      .set('Cookie', renter.cookie)
      .send({ vehicleId, startsOn: inDays(30), endsOn: inDays(36), expectedTotalAmount: 157_500 })
      .expect(201);
    await pay(pending.body.id).expect(409, /PAYMENT_NOT_PAYABLE/);
    await pay(id, { method: 'MOBILE_MONEY', network: 'MTN', phone: '12' }).expect(400);
    expect(provider.count('payment')).toBe(0);
  });

  it('attend le résultat d’un paiement lancé juste avant l’échéance', async () => {
    const id = await acceptedBooking();
    await prisma.booking.update({ where: { id }, data: { payBy: new Date(Date.now() + 60_000) } });
    const started = await pay(id).expect(201);
    expect(addJob).toHaveBeenCalledWith(
      'booking-expire',
      { bookingId: id },
      expect.objectContaining({ jobId: `booking-expire-${started.body.id}` }),
    );

    // Échéance passée, paiement en attente depuis moins de 15 minutes : pas d'expiration.
    await prisma.booking.update({ where: { id }, data: { payBy: new Date(Date.now() - 1000) } });
    const expiry = app.get(BookingExpiryService);
    expect(await expiry.run()).toBe(0);

    provider.settle(provider.last().reference, 'SUCCEEDED');
    await payments.check(started.body.id);
    expect(await prisma.booking.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'CONFIRMED',
    });
  });

  it('rembourse en totalité un paiement arrivé après l’expiration', async () => {
    const id = await acceptedBooking();
    const started = await pay(id).expect(201);
    // Le délai de grâce est écoulé sans réponse : la réservation expire.
    await prisma.booking.update({
      where: { id },
      data: { payBy: new Date(Date.now() - 60 * 60_000) },
    });
    await prisma.payment.update({
      where: { id: started.body.id },
      data: { createdAt: new Date(Date.now() - 16 * 60_000) },
    });
    await jobs.run('booking-expire', { bookingId: id });
    expect(await prisma.booking.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'EXPIRED',
    });

    provider.settle(provider.last().reference, 'SUCCEEDED');
    await jobs.run('provider-event', { kind: 'payment', reference: provider.last().reference });

    const res = await status(id, started.body.id).expect(200);
    expect(res.body).toMatchObject({ status: 'SUCCEEDED', outcome: 'REFUNDED' });
    const refund = await prisma.transfer.findFirstOrThrow({
      where: { paymentId: started.body.id },
    });
    expect(refund).toMatchObject({
      kind: 'REFUND',
      reason: 'OVERPAYMENT',
      status: 'READY',
      network: 'MTN',
      phone: renter.user.phone,
      amount: 257_500,
      feesPaidBy: 'PLATFORM',
    });
    expect(addJob).toHaveBeenCalledWith('transfer-send', { transferId: refund.id });
    const notice = await prisma.notification.findFirstOrThrow({
      where: { userId: renter.user.id, type: 'PAYMENT_REFUNDED' },
    });
    expect(notice.body).toContain('le délai de paiement était passé');
    expect(await prisma.booking.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'EXPIRED',
      paidAt: null,
    });
  });

  it('abandonne une tentative restée sans réponse trop longtemps', async () => {
    const id = await acceptedBooking();
    const started = await pay(id).expect(201);
    await prisma.payment.update({
      where: { id: started.body.id },
      data: { createdAt: new Date(Date.now() - 71 * 60_000) },
    });
    await payments.check(started.body.id);
    const res = await status(id, started.body.id).expect(200);
    expect(res.body).toMatchObject({
      status: 'FAILED',
      failure: 'Le délai de confirmation est dépassé.',
    });
  });
});
