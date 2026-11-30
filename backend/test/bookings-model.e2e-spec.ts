import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { addDays, localToday, toDateOnly } from '../src/vehicles/rental-calendar.js';
import { cityId } from './support/cities.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const day = (offset: number) =>
  new Date(`${toDateOnly(addDays(localToday(), offset))}T00:00:00.000Z`);

let referenceCounter = 0;
const nextReference = () => `DH-${String(++referenceCounter).padStart(8, '0')}`;

describe('Modèle des réservations (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let ownerId: string;
  let renterId: string;
  let vehicleId: string;

  const booking = (
    overrides: Partial<Prisma.BookingUncheckedCreateInput> & { from?: number; to?: number } = {},
  ): Prisma.BookingUncheckedCreateInput => {
    const { from = 10, to = 16, ...rest } = overrides;
    const days = to - from + 1;
    return {
      reference: nextReference(),
      vehicleId,
      renterId,
      ownerUserId: ownerId,
      startsOn: day(from),
      endsOn: day(to),
      days,
      withDriver: false,
      dailyPrice: 25_000,
      baseAmount: days * 25_000,
      totalAmount: days * 25_000,
      depositAmount: 100_000,
      commissionRateBps: 1000,
      respondBy: new Date(Date.now() + 24 * 3600 * 1000),
      ...rest,
    };
  };

  const accepted = (overrides: Parameters<typeof booking>[0] = {}) =>
    booking({
      status: 'ACCEPTED',
      respondedAt: new Date(),
      payBy: new Date(Date.now() + 12 * 3600 * 1000),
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
    vehicleId = (
      await prisma.vehicle.create({
        data: {
          ownerUserId: ownerId,
          createdById: ownerId,
          status: 'PUBLISHED',
          publishedAt: new Date(),
          category: 'SUV',
          make: 'Toyota',
          model: 'RAV4',
          year: 2020,
          transmission: 'AUTOMATIC',
          fuel: 'PETROL',
          seats: 5,
          airConditioning: true,
          color: 'Gris',
          registrationNumber: 'BC 1234 RB',
          cityId: await cityId(app),
          district: 'Cadjèhoun',
          dailyPrice: 25_000,
          depositAmount: 100_000,
          driverOption: 'BOTH',
          driverDailyPrice: 10_000,
        },
      })
    ).id;
  });

  it('enregistre une demande au prix figé, en attente par défaut', async () => {
    const created = await prisma.booking.create({
      data: booking({
        withDriver: true,
        discountPercent: 10,
        discountAmount: 17_500,
        driverDailyPrice: 10_000,
        driverAmount: 70_000,
        totalAmount: 175_000 - 17_500 + 70_000,
      }),
    });
    expect(created).toMatchObject({
      status: 'PENDING',
      days: 7,
      totalAmount: 227_500,
      currency: 'XOF',
    });
  });

  it('accepte plusieurs demandes en attente sur les mêmes dates', async () => {
    const otherRenter = (await createUser(app)).user.id;
    await prisma.booking.create({ data: booking() });
    await expect(
      prisma.booking.create({ data: booking({ renterId: otherRenter }) }),
    ).resolves.toBeDefined();
  });

  it('refuse deux réservations acceptées qui se chevauchent, même sans passer par l’API', async () => {
    const otherRenter = (await createUser(app)).user.id;
    await prisma.booking.create({ data: accepted() });
    await expect(
      prisma.booking.create({ data: accepted({ renterId: otherRenter, from: 16, to: 18 }) }),
    ).rejects.toThrow(/bookings_no_overlap/);
    await expect(
      prisma.booking.create({ data: accepted({ renterId: otherRenter, from: 17, to: 18 }) }),
    ).resolves.toBeDefined();
  });

  it('libère les dates d’une réservation annulée ou expirée', async () => {
    const first = await prisma.booking.create({ data: accepted() });
    await prisma.booking.update({
      where: { id: first.id },
      data: { status: 'EXPIRED', expiredAt: new Date() },
    });
    const otherRenter = (await createUser(app)).user.id;
    await expect(
      prisma.booking.create({ data: accepted({ renterId: otherRenter }) }),
    ).resolves.toBeDefined();
  });

  it('refuse deux demandes actives du même locataire sur des dates qui se chevauchent', async () => {
    const first = await prisma.booking.create({ data: booking() });
    await expect(prisma.booking.create({ data: booking({ from: 12, to: 20 }) })).rejects.toThrow(
      /bookings_one_request_per_renter/,
    );
    await prisma.booking.update({
      where: { id: first.id },
      data: { status: 'DECLINED', declineReason: 'VEHICLE_UNAVAILABLE', respondedAt: new Date() },
    });
    await expect(
      prisma.booking.create({ data: booking({ from: 12, to: 20 }) }),
    ).resolves.toBeDefined();
  });

  it('protège les dates bloquées d’une réservation contre une indisponibilité du propriétaire', async () => {
    const created = await prisma.booking.create({ data: accepted() });
    await prisma.vehicleUnavailability.create({
      data: {
        vehicleId,
        startsOn: created.startsOn,
        endsOn: created.endsOn,
        bookingId: created.id,
      },
    });
    await expect(
      prisma.vehicleUnavailability.create({
        data: { vehicleId, startsOn: day(14), endsOn: day(20) },
      }),
    ).rejects.toThrow(/vehicle_unavailabilities_no_overlap/);
    await expect(
      prisma.vehicleUnavailability.create({
        data: {
          vehicleId,
          startsOn: created.startsOn,
          endsOn: created.endsOn,
          bookingId: created.id,
        },
      }),
    ).rejects.toThrow();
  });

  it('refuse un prix qui ne se recalcule pas exactement', async () => {
    await expect(
      prisma.booking.create({ data: booking({ totalAmount: 174_999 }) }),
    ).rejects.toThrow(/bookings_price_check/);
    await expect(
      prisma.booking.create({ data: booking({ baseAmount: 1, totalAmount: 1 }) }),
    ).rejects.toThrow(/bookings_price_check/);
    await expect(prisma.booking.create({ data: booking({ days: 6 }) })).rejects.toThrow(
      /bookings_days_check/,
    );
    await expect(
      prisma.booking.create({ data: booking({ withDriver: true, driverDailyPrice: 10_000 }) }),
    ).rejects.toThrow(/bookings_driver_check/);
    await expect(prisma.booking.create({ data: booking({ withDriver: true }) })).rejects.toThrow(
      /bookings_driver_check/,
    );
  });

  it('exige un seul bénéficiaire et une référence au bon format', async () => {
    await expect(prisma.booking.create({ data: booking({ ownerUserId: null }) })).rejects.toThrow(
      /bookings_beneficiary_check/,
    );
    await expect(prisma.booking.create({ data: booking({ reference: 'abc' }) })).rejects.toThrow(
      /bookings_reference_check/,
    );
  });

  it('impose les champs propres à chaque statut', async () => {
    await expect(prisma.booking.create({ data: booking({ status: 'ACCEPTED' }) })).rejects.toThrow(
      /bookings_accepted_check/,
    );
    await expect(
      prisma.booking.create({ data: booking({ status: 'DECLINED', respondedAt: new Date() }) }),
    ).rejects.toThrow(/bookings_declined_check/);
    await expect(prisma.booking.create({ data: booking({ status: 'EXPIRED' }) })).rejects.toThrow(
      /bookings_expired_check/,
    );
  });

  it('enregistre les montants d’une annulation tardive et refuse des montants incohérents', async () => {
    const cancelled = {
      status: 'CANCELLED' as const,
      cancelledAt: new Date(),
      cancelledBy: 'RENTER' as const,
      from: 2,
      to: 8,
      dailyPrice: 22_500,
      baseAmount: 157_500,
      totalAmount: 157_500,
    };
    await expect(
      prisma.booking.create({
        data: booking({
          ...cancelled,
          renterRefundAmount: 178_750,
          retainedAmount: 78_750,
          retainedCommissionAmount: 7_875,
        }),
      }),
    ).resolves.toBeDefined();
    await expect(prisma.booking.create({ data: booking(cancelled) })).rejects.toThrow(
      /bookings_cancelled_check/,
    );
    await expect(
      prisma.booking.create({
        data: booking({
          ...cancelled,
          renterRefundAmount: 0,
          retainedAmount: 200_000,
          retainedCommissionAmount: 0,
        }),
      }),
    ).rejects.toThrow(/bookings_cancelled_check/);
  });

  it('exige un motif quand le propriétaire annule', async () => {
    await expect(
      prisma.booking.create({
        data: accepted({
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelledBy: 'OWNER',
          renterRefundAmount: 0,
          retainedAmount: 0,
          retainedCommissionAmount: 0,
        }),
      }),
    ).rejects.toThrow(/bookings_owner_cancel_reason_check/);
  });

  it('conserve les réservations : un locataire qui en a ne peut pas être supprimé', async () => {
    const created = await prisma.booking.create({ data: booking() });
    await prisma.bookingEvent.create({
      data: { bookingId: created.id, actorId: renterId, toStatus: 'PENDING' },
    });
    await expect(prisma.user.delete({ where: { id: renterId } })).rejects.toThrow();
    expect(await prisma.bookingEvent.count({ where: { bookingId: created.id } })).toBe(1);
  });
});
