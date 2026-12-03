import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { MockInstance } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PaymentJobs } from '../src/payments/payment-jobs.js';
import { PaymentProvider } from '../src/payments/payment-provider.js';
import { PaymentsService } from '../src/payments/payments.service.js';
import { PayoutsService } from '../src/payments/payouts.service.js';
import { TransfersService } from '../src/payments/transfers.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SmsSender } from '../src/sms/sms-sender.js';
import { inDays, publishedVehicle, randomPhone, verifiedRenter } from './support/bookings.js';
import { FakePaymentProvider } from './support/fake-payment.provider.js';
import { FakeSmsSender } from './support/fake-sms.sender.js';
import { clearRateLimits, resetState } from './support/reset.js';
import { createUser } from './support/users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

describe('Compte de versement et versements (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let payments: PaymentsService;
  let transfers: TransfersService;
  let payouts: PayoutsService;
  let jobs: PaymentJobs;
  let addJob: MockInstance<PaymentJobs['add']>;
  let owner: Actor;
  let renter: Actor;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());
  const sms = new FakeSmsSender();
  const provider = new FakePaymentProvider();
  const defaults = {
    paymentFeesPaidBy: 'PLATFORM',
    payoutFeesPaidBy: 'PLATFORM',
    payoutMaxAmount: 1_000_000,
  };

  // 7 jours à 25 000 FCFA avec 10 % à la semaine : 157 500 FCFA, plus 100 000 FCFA de caution.
  const paidBooking = async (from = 10) => {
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
    const payment = await http()
      .post(`/api/v1/bookings/mine/${id}/payments`)
      .set('Cookie', renter.cookie)
      .send({ method: 'MOBILE_MONEY', network: 'MTN', phone: renter.user.phone })
      .expect(201);
    provider.settle(provider.last().reference, 'SUCCEEDED');
    await payments.check(payment.body.id);
    return id;
  };
  const saveAccount = async (
    actor: Actor,
    account: { network?: string; phone?: string; holderName?: string } = {},
    query = '',
    status = 200,
  ) => {
    // Plusieurs codes dans un même test : l'attente entre deux envois est levée.
    await clearRateLimits(app);
    await http()
      .post(`/api/v1/payouts/account/code${query}`)
      .set('Cookie', actor.cookie)
      .expect(200);
    return http()
      .put(`/api/v1/payouts/account${query}`)
      .set('Cookie', actor.cookie)
      .send({
        network: account.network ?? 'MOOV',
        phone: account.phone ?? '+2290195000011',
        holderName: account.holderName ?? 'Koffi Mensah',
        code: sms.lastCodeFor(actor.user.phone!),
      })
      .expect(status);
  };
  const payoutOf = (bookingId: string) =>
    prisma.transfer.findFirstOrThrow({ where: { bookingId, kind: 'PAYOUT' } });
  const departure = (bookingId: string) =>
    prisma.$transaction(async (tx) =>
      payouts.departurePayout(tx, await tx.booking.findUniqueOrThrow({ where: { id: bookingId } })),
    );
  const lateCancel = (id: string) =>
    http().post(`/api/v1/bookings/mine/${id}/cancel`).set('Cookie', renter.cookie).send({});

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
    payouts = app.get(PayoutsService);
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
    addJob = vi.spyOn(jobs, 'add').mockResolvedValue();
    Object.assign(payments.settings, defaults);
    Object.assign(transfers.settings, defaults);
  });

  it('enregistre un compte après un code SMS envoyé au numéro vérifié du titulaire', async () => {
    await http().post('/api/v1/payouts/account/code').set('Cookie', owner.cookie).expect(200);
    expect(sms.sent).toEqual([
      expect.objectContaining({
        to: owner.user.phone,
        message: expect.stringContaining('compte qui reçoit vos versements'),
      }),
    ]);
    // Code erroné : rien n'est enregistré.
    await http()
      .put('/api/v1/payouts/account')
      .set('Cookie', owner.cookie)
      .send({
        network: 'MOOV',
        phone: '+2290195000011',
        holderName: 'Koffi Mensah',
        code: '000000',
      })
      .expect(400);
    expect(await prisma.payoutAccount.count()).toBe(0);

    const saved = await http()
      .put('/api/v1/payouts/account')
      .set('Cookie', owner.cookie)
      .send({
        network: 'MOOV',
        phone: '+2290195000011',
        holderName: 'Koffi Mensah',
        code: sms.lastCodeFor(owner.user.phone!),
      })
      .expect(200);
    // Un tout premier compte sert tout de suite.
    expect(saved.body).toMatchObject({
      network: 'MOOV',
      phone: '+229 01 95 •• •• 11',
      holderName: 'Koffi Mensah',
      pending: false,
    });
    const state = await http()
      .get('/api/v1/payouts/account')
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(state.body).toMatchObject({ account: { network: 'MOOV' }, holdHours: 24 });
    const notice = await prisma.notification.findFirstOrThrow({
      where: { userId: owner.user.id, type: 'PAYOUT_ACCOUNT_CHANGED' },
    });
    expect(notice).toMatchObject({ title: 'Compte de versement ajouté' });
    expect(notice.body).toContain('sur votre Moov Money +229 01 95 •• •• 11');
    expect(
      await prisma.auditEvent.findFirstOrThrow({ where: { action: 'payout_account.created' } }),
    ).toMatchObject({ actorId: owner.user.id, targetId: owner.user.id });

    // Changement : l'ancien compte reste dans l'historique, le nouveau attend 24 h.
    const changed = await saveAccount(owner, { network: 'MTN', phone: '+2290196000022' });
    expect(changed.body).toMatchObject({ network: 'MTN', pending: true });
    expect(new Date(changed.body.usableFrom).getTime()).toBeGreaterThan(Date.now() + 23 * 3600_000);
    expect(await prisma.payoutAccount.count({ where: { replacedAt: { not: null } } })).toBe(1);
    expect(await prisma.auditEvent.count({ where: { action: 'payout_account.changed' } })).toBe(1);
  });

  it('réserve le compte et les versements d’une agence à son titulaire', async () => {
    const manager = await createUser(app, { phone: randomPhone() });
    const stranger = await createUser(app, { phone: randomPhone(), roles: ['RENTER', 'OWNER'] });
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
    const query = `?agencyId=${agency.id}`;
    await http().get(`/api/v1/payouts${query}`).set('Cookie', manager.cookie).expect(403);
    await http().get(`/api/v1/payouts/account${query}`).set('Cookie', manager.cookie).expect(403);
    await http()
      .post(`/api/v1/payouts/account/code${query}`)
      .set('Cookie', manager.cookie)
      .expect(403);
    await http().get(`/api/v1/payouts${query}`).set('Cookie', stranger.cookie).expect(404);
    // Un simple locataire n'a pas de versements.
    await http().get('/api/v1/payouts').set('Cookie', renter.cookie).expect(403);

    await saveAccount(owner, {}, query);
    expect(await prisma.payoutAccount.findFirstOrThrow()).toMatchObject({
      agencyId: agency.id,
      ownerUserId: null,
    });
    expect(sms.sent.every((message) => message.to === owner.user.phone)).toBe(true);
  });

  it('verse la part retenue d’une annulation tardive, commission déduite', async () => {
    await saveAccount(owner);
    const id = await paidBooking(1);
    await lateCancel(id).expect(200);

    const payout = await payoutOf(id);
    expect(payout).toMatchObject({
      reason: 'LATE_CANCELLATION',
      status: 'READY',
      ownerUserId: owner.user.id,
      network: 'MOOV',
      phone: '+2290195000011',
      grossAmount: 78_750,
      commissionAmount: 7_875,
      amount: 70_875,
      holdUntil: null,
    });
    expect(addJob).toHaveBeenCalledWith('transfer-send', { transferId: payout.id });
    const notice = await prisma.notification.findFirstOrThrow({
      where: { userId: owner.user.id, type: 'BOOKING_CANCELLED' },
    });
    expect(notice.body).toMatch(/Annulation tardive : 70\s875 FCFA vous seront versés\./);

    await transfers.send(payout.id);
    const sent = provider.last('transfer');
    expect(sent.request).toMatchObject({
      network: 'MOOV',
      phone: '+2290195000011',
      amount: 70_875,
    });
    expect((sent.request as { motif: string }).motif).toMatch(/^Versement DH [A-Z0-9]{8}$/);
    provider.settle(sent.reference, 'SUCCEEDED');
    await transfers.check(payout.id);

    // Remboursement du locataire envoyé aussi : le journal de la réservation s'équilibre.
    const refund = await prisma.transfer.findFirstOrThrow({
      where: { bookingId: id, kind: 'REFUND' },
    });
    await transfers.send(refund.id);
    provider.settle(provider.last('transfer').reference, 'SUCCEEDED');
    await transfers.check(refund.id);
    const ledger = await prisma.ledgerEntry.groupBy({
      by: ['type'],
      where: { bookingId: id },
      _sum: { amount: true },
    });
    const total = (type: string) => ledger.find((row) => row.type === type)?._sum.amount ?? 0;
    expect(total('PAYMENT')).toBe(257_500);
    expect(total('REFUND') + total('PAYOUT') + total('COMMISSION')).toBe(257_500);

    const paidNotice = await prisma.notification.findFirstOrThrow({
      where: { userId: owner.user.id, type: 'PAYOUT_SENT' },
    });
    expect(paidNotice.body).toMatch(/^Versement envoyé : 70\s875 FCFA sur votre Moov Money/);
    const list = await http().get('/api/v1/payouts').set('Cookie', owner.cookie).expect(200);
    expect(list.body).toMatchObject({
      summary: { paidAmount: 70_875, pendingAmount: 0, debtAmount: 0 },
      payouts: [
        {
          reason: 'LATE_CANCELLATION',
          status: 'SUCCEEDED',
          amount: 70_875,
          commissionAmount: 7_875,
          vehicle: 'Toyota RAV4',
        },
      ],
    });
  });

  it('attend le compte de versement, puis part dès qu’il est enregistré', async () => {
    const id = await paidBooking(1);
    await lateCancel(id).expect(200);
    const waiting = await payoutOf(id);
    expect(waiting).toMatchObject({
      status: 'WAITING',
      waitingFor: 'PAYOUT_ACCOUNT',
      network: null,
    });
    const notice = await prisma.notification.findFirstOrThrow({
      where: { userId: owner.user.id, type: 'PAYOUT_ACTION_REQUIRED' },
    });
    expect(notice.title).toBe('En attente de votre compte de versement');
    await transfers.send(waiting.id);
    expect(provider.count('transfer')).toBe(0);

    await saveAccount(owner);
    expect(await payoutOf(id)).toMatchObject({ status: 'READY', network: 'MOOV', holdUntil: null });
    await transfers.send(waiting.id);
    expect(await payoutOf(id)).toMatchObject({ status: 'SENT' });
  });

  it('calcule le versement au départ selon qui paie les frais du virement', async () => {
    await saveAccount(owner);
    const first = await paidBooking();
    await departure(first);
    expect(await payoutOf(first)).toMatchObject({
      reason: 'DEPARTURE',
      amount: 141_750,
      commissionAmount: 15_750,
      feesPaidBy: 'PLATFORM',
    });
    // Rejoué : un seul versement.
    await expect(departure(first)).rejects.toThrow();
    expect(await prisma.transfer.count({ where: { bookingId: first, kind: 'PAYOUT' } })).toBe(1);

    Object.assign(transfers.settings, { payoutFeesPaidBy: 'BENEFICIARY' });
    const second = await paidBooking(20);
    await departure(second);
    expect(await payoutOf(second)).toMatchObject({
      amount: 139_623,
      feeAmount: 2_127,
      feesPaidBy: 'BENEFICIARY',
      grossAmount: 157_500,
    });
  });

  it('retient une dette sur les versements suivants, sans versement négatif', async () => {
    await saveAccount(owner);
    const first = await paidBooking();
    const second = await paidBooking(20);
    await prisma.ledgerEntry.create({
      data: { type: 'DEBT', amount: 150_000, ownerUserId: owner.user.id, note: 'Litige' },
    });

    await departure(first);
    const zero = await payoutOf(first);
    expect(zero).toMatchObject({ amount: 0, withheldAmount: 141_750, network: null });
    await transfers.send(zero.id);
    expect(await payoutOf(first)).toMatchObject({ status: 'SUCCEEDED' });
    expect(provider.count('transfer')).toBe(0);

    await departure(second);
    expect(await payoutOf(second)).toMatchObject({ amount: 133_500, withheldAmount: 8_250 });
    const list = await http().get('/api/v1/payouts').set('Cookie', owner.cookie).expect(200);
    expect(list.body.summary).toMatchObject({ debtAmount: 0, pendingAmount: 133_500 });
  });

  it('fait attendre 24 h les versements après un changement de compte, puis les relance', async () => {
    await saveAccount(owner);
    const id = await paidBooking();
    await departure(id);
    const payout = await payoutOf(id);

    // Refus définitif sur l'ancien compte : à corriger.
    await transfers.send(payout.id);
    provider.settle(provider.last('transfer').reference, 'FAILED', 'ACCOUNT_BLOCKED');
    await transfers.check(payout.id);
    expect(await payoutOf(id)).toMatchObject({ status: 'ACTION_REQUIRED' });
    expect(
      await prisma.notification.count({
        where: { userId: owner.user.id, type: 'PAYOUT_ACTION_REQUIRED' },
      }),
    ).toBe(1);

    addJob.mockClear();
    await saveAccount(owner, { network: 'CELTIIS', phone: '+2290140000033' });
    const relaunched = await payoutOf(id);
    expect(relaunched).toMatchObject({
      status: 'READY',
      network: 'CELTIIS',
      phone: '+2290140000033',
      attempts: 0,
    });
    expect(relaunched.holdUntil!.getTime()).toBeGreaterThan(Date.now() + 23 * 3600_000);
    expect(addJob).toHaveBeenCalledWith(
      'transfer-send',
      { transferId: payout.id },
      expect.objectContaining({ delayMs: expect.any(Number) }),
    );
    // Pas avant la fin du délai de sécurité.
    await transfers.send(payout.id);
    expect(await payoutOf(id)).toMatchObject({ status: 'READY', attempts: 0 });

    await prisma.payoutAccount.updateMany({
      where: { replacedAt: null },
      data: { usableFrom: new Date(Date.now() - 1000) },
    });
    await prisma.transfer.update({ where: { id: payout.id }, data: { holdUntil: null } });
    await transfers.send(payout.id);
    expect(provider.last('transfer').request).toMatchObject({ phone: '+2290140000033' });
  });
});
