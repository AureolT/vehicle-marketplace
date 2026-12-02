import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { day, inDays, publishedVehicle } from './support/bookings.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

// Garanties de la base pour les paiements (PAIEMENTS.md) : montants cohérents, une seule tentative en
// cours, un seul paiement qui confirme, virements bien rattachés, un seul compte de versement en service.
describe('Modèle des paiements (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ownerId: string;
  let renterId: string;
  let bookingId: string;

  const payment = (
    overrides: Partial<Prisma.PaymentUncheckedCreateInput> = {},
  ): Prisma.PaymentUncheckedCreateInput => ({
    bookingId,
    renterId,
    method: 'MOBILE_MONEY',
    network: 'MTN',
    phone: '+2290197000000',
    rentalAmount: 157_500,
    depositAmount: 100_000,
    feeAmount: 3863,
    feeRateBps: 150,
    feesPaidBy: 'PLATFORM',
    amount: 257_500,
    provider: 'development',
    idempotencyKey: randomUUID(),
    ...overrides,
  });

  const refund = (
    overrides: Partial<Prisma.TransferUncheckedCreateInput> = {},
  ): Prisma.TransferUncheckedCreateInput => ({
    dedupeKey: `refund:${randomUUID()}`,
    kind: 'REFUND',
    reason: 'CANCELLATION',
    status: 'READY',
    bookingId,
    renterId,
    network: 'MTN',
    phone: '+2290197000000',
    amount: 257_500,
    grossAmount: 257_500,
    feeAmount: 3863,
    feeRateBps: 150,
    feesPaidBy: 'PLATFORM',
    provider: 'development',
    idempotencyKey: randomUUID(),
    ...overrides,
  });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetState(app);
    ownerId = (await createUser(app, { roles: ['RENTER', 'OWNER'] })).user.id;
    renterId = (await createUser(app)).user.id;
    const vehicleId = await publishedVehicle(app, { ownerUserId: ownerId });
    bookingId = (
      await prisma.booking.create({
        data: {
          reference: 'DH-00000001',
          vehicleId,
          renterId,
          ownerUserId: ownerId,
          status: 'ACCEPTED',
          startsOn: day(inDays(10)),
          endsOn: day(inDays(16)),
          days: 7,
          withDriver: false,
          dailyPrice: 25_000,
          baseAmount: 175_000,
          discountPercent: 10,
          discountAmount: 17_500,
          totalAmount: 157_500,
          depositAmount: 100_000,
          commissionRateBps: 1000,
          respondBy: new Date(Date.now() + 24 * 3600 * 1000),
          respondedAt: new Date(),
          payBy: new Date(Date.now() + 12 * 3600 * 1000),
        },
      })
    ).id;
  });

  it('enregistre une tentative en cours, puis son résultat', async () => {
    const created = await prisma.payment.create({ data: payment() });
    expect(created).toMatchObject({ status: 'PENDING', applied: false, completedAt: null });
    await prisma.payment.update({
      where: { id: created.id },
      data: { status: 'SUCCEEDED', applied: true, completedAt: new Date() },
    });
  });

  it('vérifie le montant d’un paiement selon qui paie les frais', async () => {
    await expect(prisma.payment.create({ data: payment({ amount: 250_000 }) })).rejects.toThrow(
      /payments_amounts_check/,
    );
    await expect(
      prisma.payment.create({ data: payment({ feesPaidBy: 'RENTER' }) }),
    ).rejects.toThrow(/payments_amounts_check/);
    await prisma.payment.create({ data: payment({ feesPaidBy: 'RENTER', amount: 261_363 }) });
    await expect(
      prisma.payment.create({ data: payment({ feesPaidBy: 'BENEFICIARY' }) }),
    ).rejects.toThrow(/payments_amounts_check/);
  });

  it('exige un réseau et un numéro pour Mobile Money, aucun réseau pour la carte', async () => {
    await expect(prisma.payment.create({ data: payment({ network: null }) })).rejects.toThrow(
      /payments_method_check/,
    );
    await expect(prisma.payment.create({ data: payment({ phone: '0197000000' }) })).rejects.toThrow(
      /payments_method_check/,
    );
    await prisma.payment.create({
      data: payment({
        method: 'CARD',
        network: null,
        phone: null,
        feeAmount: 0,
        feeRateBps: 0,
        feesPaidBy: 'RENTER',
      }),
    });
  });

  it('n’accepte qu’une tentative en cours et qu’un paiement qui confirme par réservation', async () => {
    await prisma.payment.create({ data: payment() });
    await expect(prisma.payment.create({ data: payment() })).rejects.toThrow();
    const done = { status: 'SUCCEEDED' as const, completedAt: new Date() };
    await prisma.payment.updateMany({ where: { bookingId }, data: { ...done, applied: true } });
    await prisma.payment.create({ data: payment(done) });
    await expect(
      prisma.payment.create({ data: payment({ ...done, applied: true }) }),
    ).rejects.toThrow(/payments_one_applied_per_booking/);
    await expect(
      prisma.payment.create({
        data: payment({ status: 'FAILED', completedAt: new Date(), applied: true }),
      }),
    ).rejects.toThrow(/payments_applied_check/);
    await expect(prisma.payment.create({ data: payment({ status: 'FAILED' }) })).rejects.toThrow(
      /payments_completion_check/,
    );
  });

  it('rattache un remboursement au locataire, sans commission ni frais à sa charge', async () => {
    await prisma.transfer.create({ data: refund() });
    await expect(
      prisma.transfer.create({ data: refund({ ownerUserId: ownerId }) }),
    ).rejects.toThrow(/transfers_kind_check/);
    await expect(prisma.transfer.create({ data: refund({ reason: 'DEPARTURE' }) })).rejects.toThrow(
      /transfers_kind_check/,
    );
    await expect(prisma.transfer.create({ data: refund({ amount: 250_000 }) })).rejects.toThrow(
      /transfers_amounts_check/,
    );
  });

  it('vérifie le versement : commission, dette retenue et frais du bénéficiaire', async () => {
    const payout = (overrides: Partial<Prisma.TransferUncheckedCreateInput>) =>
      refund({
        kind: 'PAYOUT',
        reason: 'LATE_CANCELLATION',
        renterId: null,
        ownerUserId: ownerId,
        grossAmount: 78_750,
        commissionAmount: 7875,
        feeAmount: 1064,
        ...overrides,
      });
    await prisma.transfer.create({ data: payout({ amount: 70_875 }) });
    await prisma.transfer.create({
      data: payout({ amount: 69_811, feesPaidBy: 'BENEFICIARY' }),
    });
    await prisma.transfer.create({ data: payout({ amount: 50_875, withheldAmount: 20_000 }) });
    await expect(prisma.transfer.create({ data: payout({ amount: 78_750 }) })).rejects.toThrow(
      /transfers_amounts_check/,
    );
    await expect(
      prisma.transfer.create({ data: payout({ amount: 70_875, ownerUserId: null }) }),
    ).rejects.toThrow(/transfers_kind_check/);
  });

  it('n’envoie pas de virement sans destinataire ni référence de l’agrégateur', async () => {
    await prisma.transfer.create({ data: refund({ status: 'WAITING', network: null }) });
    await expect(prisma.transfer.create({ data: refund({ network: null }) })).rejects.toThrow(
      /transfers_recipient_check/,
    );
    await expect(prisma.transfer.create({ data: refund({ status: 'SENT' }) })).rejects.toThrow(
      /transfers_sent_check/,
    );
    const key = `refund:cancellation:${bookingId}:1`;
    await prisma.transfer.create({ data: refund({ dedupeKey: key }) });
    await expect(prisma.transfer.create({ data: refund({ dedupeKey: key }) })).rejects.toThrow();
  });

  it('garde un seul compte de versement en service par bénéficiaire', async () => {
    const account = {
      ownerUserId: ownerId,
      network: 'MTN' as const,
      phone: '+2290197000000',
      holderName: 'Koffi Dossou',
      usableFrom: new Date(),
    };
    const first = await prisma.payoutAccount.create({ data: account });
    await expect(prisma.payoutAccount.create({ data: account })).rejects.toThrow(
      /payout_accounts_one_active_per_owner/,
    );
    await prisma.payoutAccount.update({
      where: { id: first.id },
      data: { replacedAt: new Date() },
    });
    await prisma.payoutAccount.create({ data: account });
    await expect(
      prisma.payoutAccount.create({ data: { ...account, ownerUserId: null } }),
    ).rejects.toThrow(/payout_accounts_beneficiary_check/);
  });

  it('n’inscrit au journal que des montants positifs', async () => {
    await prisma.ledgerEntry.create({ data: { type: 'PAYMENT', amount: 257_500, bookingId } });
    await expect(
      prisma.ledgerEntry.create({ data: { type: 'REFUND', amount: -1, bookingId } }),
    ).rejects.toThrow(/ledger_entries_amount_check/);
  });
});
