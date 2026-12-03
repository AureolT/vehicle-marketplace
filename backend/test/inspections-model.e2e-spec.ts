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

// Garanties de la base pour les contrats et les états des lieux (ETATS_DES_LIEUX.md) : un contrat et un
// état des lieux de chaque sorte par réservation, retenue bornée par la caution, statuts cohérents,
// une photo par vue obligatoire, retenue versée sans commission.
describe('Modèle des contrats et des états des lieux (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ownerId: string;
  let renterId: string;
  let bookingId: string;

  const sha = 'a'.repeat(64);

  const inspection = (
    overrides: Partial<Prisma.InspectionUncheckedCreateInput> = {},
  ): Prisma.InspectionUncheckedCreateInput => ({
    bookingId,
    kind: 'DEPARTURE',
    depositAmount: 100_000,
    ...overrides,
  });

  const submitted = {
    status: 'SUBMITTED' as const,
    version: 1,
    submittedAt: new Date(),
    odometerKm: 84_312,
    fuelLevel: 'THREE_QUARTERS' as const,
    cleanliness: 'CLEAN' as const,
  };

  const file = (
    inspectionId: string,
    overrides: Partial<Prisma.InspectionFileUncheckedCreateInput> = {},
  ): Prisma.InspectionFileUncheckedCreateInput => ({
    inspectionId,
    kind: 'FRONT',
    contentType: 'image/jpeg',
    size: 120_000,
    sha256: sha,
    storageKey: `inspections/${bookingId}/${randomUUID()}`,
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
          status: 'CONFIRMED',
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
          dailyMileageLimitKm: 200,
          commissionRateBps: 1000,
          respondBy: new Date(Date.now() + 24 * 3600 * 1000),
          respondedAt: new Date(),
          payBy: new Date(Date.now() + 12 * 3600 * 1000),
          paidAt: new Date(),
        },
      })
    ).id;
  });

  it('garde un seul contrat figé par réservation, avec une empreinte valide', async () => {
    const contract = {
      bookingId,
      templateVersion: 1,
      content: { parties: {} },
      sha256: sha,
      ownerAcceptedAt: new Date(),
      ownerAcceptedById: ownerId,
      renterAcceptedAt: new Date(),
    };
    await prisma.contract.create({ data: contract });
    await expect(prisma.contract.create({ data: contract })).rejects.toThrow(/booking_id/);
    await prisma.contract.deleteMany();
    await expect(
      prisma.contract.create({ data: { ...contract, sha256: 'Z'.repeat(64) } }),
    ).rejects.toThrow(/contracts_sha256_check/);
    await expect(
      prisma.contract.create({ data: { ...contract, content: ['texte'] } }),
    ).rejects.toThrow(/contracts_content_check/);
  });

  it('garde un seul état des lieux de départ et un de retour par réservation', async () => {
    await prisma.inspection.create({ data: inspection() });
    await prisma.inspection.create({ data: inspection({ kind: 'RETURN' }) });
    await expect(prisma.inspection.create({ data: inspection() })).rejects.toThrow(
      /booking_id|kind/,
    );
  });

  it('exige les relevés pour envoyer, et une réponse datée pour signer', async () => {
    await expect(
      prisma.inspection.create({ data: inspection({ ...submitted, odometerKm: null }) }),
    ).rejects.toThrow(/inspections_submitted_check/);
    await expect(
      prisma.inspection.create({ data: inspection({ ...submitted, status: 'SIGNED' }) }),
    ).rejects.toThrow(/inspections_answered_check/);
    await expect(
      prisma.inspection.create({ data: inspection({ odometerKm: 3_000_000 }) }),
    ).rejects.toThrow(/inspections_odometer_check/);
    const signed = await prisma.inspection.create({
      data: inspection({
        ...submitted,
        status: 'SIGNED',
        answeredAt: new Date(),
        answerMethod: 'SMS_CODE',
      }),
    });
    expect(signed).toMatchObject({ status: 'SIGNED', equipment: [], retentionAmount: 0 });
  });

  it('borne la retenue par la caution et exige son motif', async () => {
    const back = { ...submitted, kind: 'RETURN' as const, respondBy: new Date() };
    await expect(
      prisma.inspection.create({
        data: inspection({
          ...back,
          retentionAmount: 100_001,
          retentionReason: 'DAMAGE',
          retentionComment: 'Portière',
        }),
      }),
    ).rejects.toThrow(/inspections_amounts_check/);
    await expect(
      prisma.inspection.create({ data: inspection({ ...back, retentionAmount: 25_000 }) }),
    ).rejects.toThrow(/inspections_amounts_check/);
    await expect(
      prisma.inspection.create({ data: inspection({ ...submitted, kind: 'RETURN' }) }),
    ).rejects.toThrow(/inspections_respond_by_check/);
    await prisma.inspection.create({
      data: inspection({
        ...back,
        retentionAmount: 25_000,
        retentionReason: 'DAMAGE',
        retentionComment: 'Rayure de 15 cm sur la portière arrière droite',
      }),
    });
  });

  it('réserve la retenue, la contestation et l’acceptation tacite au retour', async () => {
    await expect(
      prisma.inspection.create({
        data: inspection({
          retentionAmount: 1000,
          retentionReason: 'OTHER',
          retentionComment: 'Non',
        }),
      }),
    ).rejects.toThrow(/inspections_departure_check/);
    await expect(
      prisma.inspection.create({
        data: inspection({
          ...submitted,
          status: 'SIGNED',
          answeredAt: new Date(),
          answerMethod: 'TACIT',
        }),
      }),
    ).rejects.toThrow(/inspections_departure_check/);
    const contested = {
      ...submitted,
      kind: 'RETURN' as const,
      status: 'CONTESTED' as const,
      respondBy: new Date(),
      answeredAt: new Date(),
      answerMethod: 'APP' as const,
      retentionAmount: 25_000,
      retentionReason: 'DAMAGE' as const,
      retentionComment: 'Portière',
    };
    await expect(prisma.inspection.create({ data: inspection(contested) })).rejects.toThrow(
      /inspections_contested_check/,
    );
    await prisma.inspection.create({
      data: inspection({ ...contested, renterComment: 'La rayure était déjà là.' }),
    });
  });

  it('accepte une photo par vue obligatoire, des photos en plus, et un PDF seulement comme justificatif', async () => {
    const { id } = await prisma.inspection.create({ data: inspection() });
    await prisma.inspectionFile.create({ data: file(id) });
    await expect(prisma.inspectionFile.create({ data: file(id) })).rejects.toThrow(
      /inspection_files_one_per_view|inspection_id/,
    );
    await prisma.inspectionFile.create({ data: file(id, { kind: 'EXTRA' }) });
    await prisma.inspectionFile.create({ data: file(id, { kind: 'EXTRA' }) });
    await expect(
      prisma.inspectionFile.create({
        data: file(id, { kind: 'BACK', contentType: 'application/pdf' }),
      }),
    ).rejects.toThrow(/inspection_files_type_check/);
    await prisma.inspectionFile.create({
      data: file(id, { kind: 'RETENTION_PROOF', contentType: 'application/pdf' }),
    });
    await expect(
      prisma.inspectionFile.create({ data: file(id, { kind: 'DAMAGE' }) }),
    ).rejects.toThrow(/inspection_files_damage_check/);
    const damage = await prisma.inspectionDamage.create({
      data: { inspectionId: id, area: 'Pare-chocs arrière', description: 'Rayure de 10 cm' },
    });
    await prisma.inspectionFile.create({ data: file(id, { kind: 'DAMAGE', damageId: damage.id }) });
    await prisma.inspectionDamage.delete({ where: { id: damage.id } });
    expect(await prisma.inspectionFile.count({ where: { kind: 'DAMAGE' } })).toBe(0);
  });

  it('exige un texte pour une différence signalée', async () => {
    const { id } = await prisma.inspection.create({ data: inspection() });
    await expect(
      prisma.inspectionRemark.create({
        data: { inspectionId: id, kind: 'DIFFERENCE', version: 1, authorId: renterId },
      }),
    ).rejects.toThrow(/inspection_remarks_check/);
    await prisma.inspectionRemark.create({
      data: { inspectionId: id, kind: 'REOPENED', version: 1, authorId: ownerId },
    });
  });

  it('date le départ et la fin de la location', async () => {
    await expect(
      prisma.booking.update({ where: { id: bookingId }, data: { status: 'IN_PROGRESS' } }),
    ).rejects.toThrow(/bookings_started_check/);
    const startedAt = new Date();
    await prisma.booking.update({
      where: { id: bookingId },
      data: { status: 'IN_PROGRESS', startedAt },
    });
    await expect(
      prisma.booking.update({ where: { id: bookingId }, data: { status: 'COMPLETED' } }),
    ).rejects.toThrow(/bookings_completed_check/);
    await expect(
      prisma.booking.update({
        where: { id: bookingId },
        data: { status: 'COMPLETED', completedAt: new Date(startedAt.getTime() - 1000) },
      }),
    ).rejects.toThrow(/bookings_completed_check/);
    await prisma.booking.update({
      where: { id: bookingId },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
  });

  it('verse la retenue sur la caution au bénéficiaire sans commission', async () => {
    const retention = (commissionAmount: number): Prisma.TransferUncheckedCreateInput => ({
      dedupeKey: `payout:${randomUUID()}`,
      kind: 'PAYOUT',
      reason: 'DEPOSIT_RETENTION',
      status: 'WAITING',
      bookingId,
      ownerUserId: ownerId,
      amount: 25_000 - commissionAmount,
      grossAmount: 25_000,
      commissionAmount,
      feeAmount: 375,
      feeRateBps: 150,
      feesPaidBy: 'PLATFORM',
      provider: 'development',
      idempotencyKey: randomUUID(),
    });
    await expect(prisma.transfer.create({ data: retention(2500) })).rejects.toThrow(
      /transfers_kind_check/,
    );
    await prisma.transfer.create({ data: retention(0) });
  });
});
