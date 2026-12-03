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

// Garanties de la base pour les litiges et l'administration (ADMINISTRATION.md) : un litige ouvert à la
// fois par réservation, statut cohérent avec la décision, partage du remboursement, messages non vides,
// paiement mis de côté avec le montant reçu, motif de suspension.
describe('Modèle des litiges et de l’administration (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ownerId: string;
  let renterId: string;
  let bookingId: string;

  const later = (hours: number) => new Date(Date.now() + hours * 3600 * 1000);

  const dispute = (
    overrides: Partial<Prisma.DisputeUncheckedCreateInput> = {},
  ): Prisma.DisputeUncheckedCreateInput => ({
    reference: 'LIT-7Q2K9M',
    bookingId,
    openedBy: 'RENTER',
    openedById: renterId,
    reason: 'VEHICLE_PROBLEM',
    description: 'Panne le troisième jour, véhicule rendu.',
    respondBy: later(48),
    decideBy: later(120),
    ...overrides,
  });

  const decision = {
    status: 'RESOLVED' as const,
    resolvedAt: new Date(),
    decision: 'Deux jours sur six remboursés.',
    depositToOwnerAmount: 0,
    depositToRenterAmount: 0,
    renterRefundAmount: 52_500,
    commissionRefundAmount: 5_250,
    payoutReductionAmount: 0,
    ownerDebtAmount: 47_250,
    ownerPayoutAmount: 0,
  };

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
          status: 'CONFIRMED',
          startsOn: day(inDays(-3)),
          endsOn: day(inDays(2)),
          days: 6,
          withDriver: false,
          dailyPrice: 26_250,
          baseAmount: 157_500,
          totalAmount: 157_500,
          depositAmount: 100_000,
          commissionRateBps: 1000,
          respondBy: new Date(Date.now() - 10 * 24 * 3600 * 1000),
          respondedAt: new Date(Date.now() - 10 * 24 * 3600 * 1000),
          paidAt: new Date(Date.now() - 9 * 24 * 3600 * 1000),
          createdAt: new Date(Date.now() - 11 * 24 * 3600 * 1000),
          payBy: new Date(Date.now() - 9 * 24 * 3600 * 1000),
        },
      })
    ).id;
    await prisma.booking.update({
      where: { id: bookingId },
      data: { status: 'IN_PROGRESS', startedAt: new Date(Date.now() - 3 * 24 * 3600 * 1000) },
    });
  });

  it('garde un seul litige ouvert par réservation', async () => {
    const first = await prisma.dispute.create({ data: dispute() });
    await expect(
      prisma.dispute.create({ data: dispute({ reference: 'LIT-AAAAAA' }) }),
    ).rejects.toThrow(/disputes_one_open_per_booking|booking_id/);

    await prisma.dispute.update({ where: { id: first.id }, data: { status: 'IN_REVIEW' } });
    await expect(
      prisma.dispute.create({ data: dispute({ reference: 'LIT-AAAAAA' }) }),
    ).rejects.toThrow(/disputes_one_open_per_booking|booking_id/);

    await prisma.dispute.update({ where: { id: first.id }, data: decision });
    const second = await prisma.dispute.create({ data: dispute({ reference: 'LIT-AAAAAA' }) });
    await prisma.dispute.update({
      where: { id: second.id },
      data: { status: 'WITHDRAWN', withdrawnAt: new Date() },
    });
    await prisma.dispute.create({ data: dispute({ reference: 'LIT-BBBBBB' }) });
    expect(await prisma.dispute.count({ where: { bookingId } })).toBe(3);
  });

  it('refuse une référence mal formée et une description vide', async () => {
    await expect(
      prisma.dispute.create({ data: dispute({ reference: 'DH-0001' }) }),
    ).rejects.toThrow(/disputes_reference_check/);
    await expect(prisma.dispute.create({ data: dispute({ description: '  ' }) })).rejects.toThrow(
      /disputes_text_check/,
    );
    await expect(prisma.dispute.create({ data: dispute({ contestedAmount: -1 }) })).rejects.toThrow(
      /disputes_amounts_check/,
    );
  });

  it('réserve le litige automatique au locataire qui conteste une retenue, l’absence au loueur', async () => {
    await expect(prisma.dispute.create({ data: dispute({ automatic: true }) })).rejects.toThrow(
      /disputes_opener_check/,
    );
    await expect(
      prisma.dispute.create({ data: dispute({ reason: 'RENTER_NO_SHOW' }) }),
    ).rejects.toThrow(/disputes_opener_check/);
    await prisma.dispute.create({
      data: dispute({ automatic: true, reason: 'DEPOSIT', contestedAmount: 40_000 }),
    });
  });

  it('exige une décision complète pour trancher, rien d’autre pour un retrait', async () => {
    const { id } = await prisma.dispute.create({ data: dispute() });
    await expect(
      prisma.dispute.update({
        where: { id },
        data: { status: 'RESOLVED', resolvedAt: new Date() },
      }),
    ).rejects.toThrow(/disputes_status_check/);
    await expect(
      prisma.dispute.update({ where: { id }, data: { status: 'WITHDRAWN' } }),
    ).rejects.toThrow(/disputes_status_check/);
    await expect(
      prisma.dispute.update({ where: { id }, data: { decision: 'Trop tôt.' } }),
    ).rejects.toThrow(/disputes_status_check/);
    await expect(
      prisma.dispute.update({ where: { id }, data: { ...decision, ownerDebtAmount: 40_000 } }),
    ).rejects.toThrow(/disputes_refund_split_check/);
    await expect(
      prisma.dispute.update({ where: { id }, data: { ...decision, ownerPayoutAmount: 10_000 } }),
    ).rejects.toThrow(/disputes_refund_split_check/);
    await prisma.dispute.update({ where: { id }, data: decision });
  });

  it('verse le reste du prix au loueur seulement pour un locataire absent', async () => {
    const { id } = await prisma.dispute.create({
      data: dispute({ openedBy: 'OWNER', openedById: ownerId, reason: 'RENTER_NO_SHOW' }),
    });
    await expect(prisma.dispute.update({ where: { id }, data: decision })).rejects.toThrow(
      /disputes_refund_split_check/,
    );
    await prisma.dispute.update({
      where: { id },
      data: {
        ...decision,
        depositToRenterAmount: 100_000,
        renterRefundAmount: 78_750,
        commissionRefundAmount: 0,
        ownerDebtAmount: 0,
        ownerPayoutAmount: 70_875,
      },
    });
  });

  it('garde des messages non vides, effacés avec leurs pièces', async () => {
    const { id: disputeId } = await prisma.dispute.create({ data: dispute() });
    await expect(
      prisma.disputeMessage.create({
        data: { disputeId, authorId: renterId, authorRole: 'RENTER', body: ' ' },
      }),
    ).rejects.toThrow(/dispute_messages_body_check/);
    const message = await prisma.disputeMessage.create({
      data: {
        disputeId,
        authorId: ownerId,
        authorRole: 'OWNER',
        body: 'Carnet d’entretien joint.',
      },
    });
    const file = {
      messageId: message.id,
      contentType: 'image/jpeg',
      sha256: 'a'.repeat(64),
      storageKey: `disputes/${randomUUID()}.jpg`,
    };
    await expect(prisma.disputeFile.create({ data: { ...file, size: 0 } })).rejects.toThrow(
      /dispute_files_size_check/,
    );
    await prisma.disputeFile.create({ data: { ...file, size: 1024 } });
    await prisma.disputeMessage.delete({ where: { id: message.id } });
    expect(await prisma.disputeFile.count()).toBe(0);
  });

  it('met un paiement de côté avec le montant et la devise reçus, sans l’appliquer', async () => {
    const payment = (overrides: Partial<Prisma.PaymentUncheckedCreateInput>) =>
      prisma.payment.create({
        data: {
          bookingId,
          renterId,
          method: 'MOBILE_MONEY',
          network: 'MTN',
          phone: '+22997000000',
          rentalAmount: 157_500,
          depositAmount: 100_000,
          feeAmount: 0,
          feeRateBps: 0,
          feesPaidBy: 'PLATFORM',
          amount: 257_500,
          provider: 'development',
          idempotencyKey: randomUUID(),
          completedAt: new Date(),
          ...overrides,
        },
      });
    await expect(payment({ status: 'SET_ASIDE' })).rejects.toThrow(/payments_set_aside_check/);
    await expect(
      payment({
        status: 'SET_ASIDE',
        receivedAmount: 200_000,
        receivedCurrency: 'XOF',
        applied: true,
      }),
    ).rejects.toThrow(/payments_set_aside_check|payments_applied_check/);
    await payment({ status: 'SET_ASIDE', receivedAmount: 200_000, receivedCurrency: 'XOF' });
  });

  it('refuse un motif de suspension vide', async () => {
    await expect(
      prisma.user.update({
        where: { id: ownerId },
        data: { status: 'SUSPENDED', suspendedAt: new Date(), suspensionReason: '  ' },
      }),
    ).rejects.toThrow(/users_suspension_reason_check/);
    await prisma.user.update({
      where: { id: ownerId },
      data: {
        status: 'SUSPENDED',
        suspendedAt: new Date(),
        suspensionReason: 'Paiements demandés hors de Dohoun',
      },
    });
  });
});
