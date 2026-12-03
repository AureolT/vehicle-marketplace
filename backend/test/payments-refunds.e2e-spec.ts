import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { MockInstance } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PaymentJobs } from '../src/payments/payment-jobs.js';
import { PaymentProvider, PaymentProviderError } from '../src/payments/payment-provider.js';
import { PaymentsService } from '../src/payments/payments.service.js';
import { TransfersService } from '../src/payments/transfers.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { inDays, publishedVehicle, verifiedRenter } from './support/bookings.js';
import { FakePaymentProvider } from './support/fake-payment.provider.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

describe('Remboursements du locataire (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let payments: PaymentsService;
  let transfers: TransfersService;
  let jobs: PaymentJobs;
  let addJob: MockInstance<PaymentJobs['add']>;
  let owner: Actor;
  let renter: Actor;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());
  const sms = new FakeSmsSender();
  const provider = new FakePaymentProvider();
  const defaults = {
    cardEnabled: false,
    paymentFeesPaidBy: 'PLATFORM',
    payoutMaxAmount: 1_000_000,
  };

  // 7 jours à 25 000 FCFA avec 10 % à la semaine : 157 500 FCFA, plus 100 000 FCFA de caution.
  const paidBooking = async ({ from = 10, method = 'MOBILE_MONEY' } = {}) => {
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
    const body =
      method === 'CARD'
        ? { method: 'CARD' }
        : { method: 'MOBILE_MONEY', network: 'MTN', phone: renter.user.phone };
    const payment = await http()
      .post(`/api/v1/bookings/mine/${id}/payments`)
      .set('Cookie', renter.cookie)
      .send(body)
      .expect(201);
    provider.settle(provider.last().reference, 'SUCCEEDED');
    await payments.check(payment.body.id);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).status).toBe('CONFIRMED');
    return id;
  };
  const renterCancel = (id: string) =>
    http().post(`/api/v1/bookings/mine/${id}/cancel`).set('Cookie', renter.cookie).send({});
  const refunds = (id: string) =>
    http().get(`/api/v1/bookings/mine/${id}/refunds`).set('Cookie', renter.cookie);
  const refundOf = (id: string) =>
    prisma.transfer.findFirstOrThrow({ where: { bookingId: id, kind: 'REFUND' } });
  // Le virement est de nouveau dû : son délai d'attente est levé.
  const due = (transferId: string) =>
    prisma.transfer.update({ where: { id: transferId }, data: { nextAttemptAt: new Date() } });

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
    transfers = app.get(TransfersService);
    jobs = app.get(PaymentJobs);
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
    provider.clear();
    vi.restoreAllMocks();
    addJob = vi.spyOn(jobs, 'add').mockResolvedValue();
    Object.assign(payments.settings, defaults);
    Object.assign(transfers.settings, defaults);
  });

  afterEach(() => {
    expect(sms.sent).toEqual([]);
  });

  it('rend tout sur le numéro qui a payé quand le locataire annule tôt', async () => {
    const id = await paidBooking();
    await renterCancel(id).expect(200);

    const refund = await refundOf(id);
    expect(refund).toMatchObject({
      reason: 'CANCELLATION',
      status: 'READY',
      network: 'MTN',
      phone: renter.user.phone,
      amount: 257_500,
      feesPaidBy: 'PLATFORM',
    });
    expect(addJob).toHaveBeenCalledWith('transfer-send', { transferId: refund.id });
    const receipt = await prisma.notification.findFirstOrThrow({
      where: { userId: renter.user.id, type: 'BOOKING_CANCELLED' },
    });
    expect(receipt.body).toMatch(
      /257\s500 FCFA vous seront remboursés sur votre MTN Mobile Money \+229 01 97 •• •• \d\d\./,
    );

    await transfers.send(refund.id);
    const sent = provider.last('transfer');
    expect(sent.request).toMatchObject({
      network: 'MTN',
      phone: renter.user.phone,
      amount: 257_500,
      idempotencyKey: refund.idempotencyKey,
    });
    expect((sent.request as { motif: string }).motif).toMatch(/^Remboursement DH [A-Z0-9]{8}$/);
    expect(await refundOf(id)).toMatchObject({ status: 'SENT', providerReference: sent.reference });
    expect((await refunds(id).expect(200)).body).toEqual([
      expect.objectContaining({ status: 'SENT', amount: 257_500, network: 'MTN' }),
    ]);

    // Message de l'agrégateur, reçu deux fois : un seul remboursement inscrit.
    provider.settle(sent.reference, 'SUCCEEDED');
    await jobs.run('provider-event', { kind: 'transfer', reference: sent.reference });
    await jobs.run('provider-event', { kind: 'transfer', reference: sent.reference });
    expect(await refundOf(id)).toMatchObject({
      status: 'SUCCEEDED',
      completedAt: expect.any(Date),
    });
    const ledger = await prisma.ledgerEntry.groupBy({
      by: ['type'],
      where: { bookingId: id },
      _sum: { amount: true },
      orderBy: { type: 'asc' },
    });
    expect(ledger.map((row) => [row.type, row._sum.amount])).toEqual([
      ['PAYMENT', 257_500],
      ['REFUND', 257_500],
      ['PROVIDER_FEE', 7_726],
    ]);
    const notices = await prisma.notification.findMany({
      where: { userId: renter.user.id, type: 'REFUND_SENT' },
    });
    expect(notices).toHaveLength(1);
    expect(notices[0].body).toMatch(
      /^Remboursement envoyé : 257\s500 FCFA sur votre MTN Mobile Money/,
    );

    // Annulation renvoyée : refusée, toujours un seul remboursement.
    await renterCancel(id).expect(409);
    expect(await prisma.transfer.count({ where: { bookingId: id } })).toBe(1);
  });

  it('rend la caution et la moitié du prix moins de 48 h avant le départ', async () => {
    const id = await paidBooking({ from: 1 });
    await renterCancel(id).expect(200);
    expect(await refundOf(id)).toMatchObject({ amount: 178_750, status: 'READY' });
  });

  it('rend aussi les frais payés par le locataire quand le loueur annule', async () => {
    Object.assign(payments.settings, { paymentFeesPaidBy: 'RENTER' });
    const id = await paidBooking();
    expect(await prisma.payment.findFirstOrThrow({ where: { bookingId: id } })).toMatchObject({
      amount: 261_363,
      feeAmount: 3_863,
    });
    await http()
      .post(`/api/v1/bookings/received/${id}/cancel`)
      .set('Cookie', owner.cookie)
      .send({ reason: 'VEHICLE_UNAVAILABLE' })
      .expect(200);
    expect(await refundOf(id)).toMatchObject({ amount: 261_363 });
    const notice = await prisma.notification.findFirstOrThrow({
      where: { userId: renter.user.id, type: 'BOOKING_CANCELLED' },
    });
    expect(notice.body).toMatch(/remboursé en totalité \(261\s363 FCFA\)/);
  });

  it('attend le réseau choisi par le locataire après un paiement par carte', async () => {
    Object.assign(payments.settings, { cardEnabled: true });
    const id = await paidBooking({ method: 'CARD' });
    await renterCancel(id).expect(200);
    const waiting = await refundOf(id);
    expect(waiting).toMatchObject({
      status: 'WAITING',
      waitingFor: 'RENTER_NETWORK',
      network: null,
      phone: renter.user.phone,
    });
    const receipt = await prisma.notification.findFirstOrThrow({
      where: { userId: renter.user.id, type: 'BOOKING_CANCELLED' },
    });
    expect(receipt.body).toContain('choisissez le réseau de votre numéro depuis la réservation');
    await transfers.send(waiting.id);
    expect(provider.count('transfer')).toBe(0);

    const stranger = await verifiedRenter(app);
    await http()
      .post(`/api/v1/bookings/mine/${id}/refunds/network`)
      .set('Cookie', stranger.cookie)
      .send({ network: 'MOOV' })
      .expect(404);
    const res = await http()
      .post(`/api/v1/bookings/mine/${id}/refunds/network`)
      .set('Cookie', renter.cookie)
      .send({ network: 'MOOV' })
      .expect(200);
    expect(res.body).toEqual([
      expect.objectContaining({ status: 'READY', network: 'MOOV', waitingFor: null }),
    ]);
    expect(addJob).toHaveBeenCalledWith('transfer-send', { transferId: waiting.id });
    await http()
      .post(`/api/v1/bookings/mine/${id}/refunds/network`)
      .set('Cookie', renter.cookie)
      .send({ network: 'MTN' })
      .expect(409, /REFUND_NOTHING_TO_FIX/);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'refund.destination_changed', targetId: id },
      }),
    ).toBe(1);
  });

  it('relance un virement après une erreur passagère, puis le met à corriger', async () => {
    const id = await paidBooking();
    await renterCancel(id).expect(200);
    const refund = await refundOf(id);

    provider.nextError = new PaymentProviderError('UNAVAILABLE', 'Service indisponible');
    await transfers.send(refund.id);
    const first = await refundOf(id);
    expect(first).toMatchObject({
      status: 'READY',
      attempts: 1,
      idempotencyKey: refund.idempotencyKey,
    });
    expect(first.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now());
    // Pas encore dû : aucun nouvel envoi.
    await transfers.send(refund.id);
    expect((await refundOf(id)).attempts).toBe(1);

    // Échec déclaré par l'agrégateur : nouvel essai, avec une nouvelle clé.
    await due(refund.id);
    await transfers.send(refund.id);
    provider.settle(provider.last('transfer').reference, 'FAILED', 'TIMEOUT');
    await transfers.check(refund.id);
    const second = await refundOf(id);
    expect(second).toMatchObject({ status: 'READY', attempts: 2, providerReference: null });
    expect(second.idempotencyKey).not.toBe(refund.idempotencyKey);

    // Troisième et dernier essai.
    await due(refund.id);
    provider.nextError = new Error('socket hang up');
    await transfers.send(refund.id);
    expect(await refundOf(id)).toMatchObject({ status: 'ACTION_REQUIRED', attempts: 3 });
    const notice = await prisma.notification.findFirstOrThrow({
      where: { userId: renter.user.id, type: 'REFUND_ACTION_REQUIRED' },
    });
    expect(notice.body).toContain('Choisissez le réseau de votre numéro vérifié');
    expect((await refunds(id).expect(200)).body[0]).toMatchObject({
      status: 'ACTION_REQUIRED',
      failure: 'Le service de paiement n’a pas répondu après plusieurs essais.',
    });

    // Le locataire choisit un réseau : le remboursement repart, compteur remis à zéro.
    await http()
      .post(`/api/v1/bookings/mine/${id}/refunds/network`)
      .set('Cookie', renter.cookie)
      .send({ network: 'CELTIIS' })
      .expect(200);
    expect(await refundOf(id)).toMatchObject({ status: 'READY', attempts: 0, network: 'CELTIIS' });
  });

  it('met à corriger un numéro refusé, sans nouvel essai', async () => {
    const id = await paidBooking();
    await renterCancel(id).expect(200);
    const refund = await refundOf(id);
    await transfers.send(refund.id);
    provider.settle(provider.last('transfer').reference, 'FAILED', 'INVALID_PHONE_NUMBER');
    await transfers.check(refund.id);
    expect(await refundOf(id)).toMatchObject({
      status: 'ACTION_REQUIRED',
      attempts: 1,
      failureReason: 'INVALID_PHONE_NUMBER',
      providerReference: null,
    });
  });

  it('attend que le solde du réseau suffise, sans compter d’essai', async () => {
    const id = await paidBooking();
    await renterCancel(id).expect(200);
    const refund = await refundOf(id);
    provider.nextError = new PaymentProviderError('INSUFFICIENT_BALANCE', 'Solde insuffisant');
    await transfers.send(refund.id);
    expect(await refundOf(id)).toMatchObject({
      status: 'READY',
      attempts: 0,
      waitingFor: 'PLATFORM_BALANCE',
    });
    expect(
      await prisma.auditEvent.count({ where: { action: 'transfer.waiting', targetId: refund.id } }),
    ).toBe(1);

    // Le balayage reprend le virement quand l'attente est finie.
    await prisma.transfer.update({
      where: { id: refund.id },
      data: { nextAttemptAt: new Date(Date.now() - 120_000) },
    });
    await transfers.sweep();
    expect(await refundOf(id)).toMatchObject({ status: 'SENT', attempts: 1, waitingFor: null });
  });

  it('découpe un remboursement au-dessus du plafond d’un virement', async () => {
    Object.assign(transfers.settings, { payoutMaxAmount: 100_000 });
    const id = await paidBooking();
    await renterCancel(id).expect(200);
    const parts = await prisma.transfer.findMany({
      where: { bookingId: id },
      orderBy: { part: 'asc' },
      select: { part: true, amount: true },
    });
    expect(parts).toEqual([
      { part: 1, amount: 85_834 },
      { part: 2, amount: 85_833 },
      { part: 3, amount: 85_833 },
    ]);
  });
});
