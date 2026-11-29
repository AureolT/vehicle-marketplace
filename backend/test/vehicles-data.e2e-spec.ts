import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import type { Prisma, User } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cityId } from './support/cities.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

let cotonouId: string;
describe('Données des véhicules (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let owner: User;

  const vehicle = (overrides: Partial<Prisma.VehicleUncheckedCreateInput> = {}) =>
    prisma.vehicle.create({
      data: {
        ownerUserId: owner.id,
        createdById: owner.id,
        category: 'SUV',
        make: 'Toyota',
        model: 'RAV4',
        year: 2019,
        transmission: 'AUTOMATIC',
        fuel: 'PETROL',
        seats: 5,
        airConditioning: true,
        color: 'Gris',
        registrationNumber: 'AB 1234 RB',
        cityId: cotonouId,
        district: 'Fidjrossè',
        dailyPrice: 35_000,
        depositAmount: 200_000,
        driverOption: 'BOTH',
        driverDailyPrice: 10_000,
        ...overrides,
      },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    cotonouId = await cityId(app);
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetState(app);
    owner = (await createUser(app, { roles: ['RENTER', 'OWNER'] })).user;
  });

  afterAll(async () => {
    await app.close();
  });

  it('crée une annonce en brouillon, en francs CFA, au Bénin par défaut', async () => {
    await expect(vehicle()).resolves.toMatchObject({
      status: 'DRAFT',
      currency: 'XOF',
      countryCode: 'BJ',
    });
  });

  it('rattache un véhicule à une personne ou à une agence, jamais aux deux ni à aucune', async () => {
    const agency = await prisma.agency.create({
      data: { name: 'Bill car', phone: '+2290196000001', city: 'Cotonou', createdById: owner.id },
    });
    await expect(vehicle({ ownerUserId: null, agencyId: agency.id })).resolves.toBeDefined();
    await expect(
      vehicle({ agencyId: agency.id, registrationNumber: 'AB 0001 RB' }),
    ).rejects.toThrow(/vehicles_one_owner_check/);
    await expect(vehicle({ ownerUserId: null, registrationNumber: 'AB 0002 RB' })).rejects.toThrow(
      /vehicles_one_owner_check/,
    );
  });

  it('exige un supplément chauffeur si et seulement si le chauffeur est proposé', async () => {
    await expect(vehicle({ driverDailyPrice: null })).rejects.toThrow(
      /vehicles_driver_price_check/,
    );
    await expect(vehicle({ driverOption: 'WITHOUT_DRIVER' })).rejects.toThrow(
      /vehicles_driver_price_check/,
    );
    await expect(
      vehicle({ driverOption: 'WITHOUT_DRIVER', driverDailyPrice: null }),
    ).resolves.toBeDefined();
  });

  it('refuse des montants ou des caractéristiques hors limites', async () => {
    await expect(vehicle({ dailyPrice: 500 })).rejects.toThrow(/vehicles_daily_price_check/);
    await expect(vehicle({ weeklyDiscountPercent: 95 })).rejects.toThrow(
      /vehicles_discounts_check/,
    );
    await expect(vehicle({ year: 1975 })).rejects.toThrow(/vehicles_year_check/);
    await expect(vehicle({ registrationNumber: 'ab-12' })).rejects.toThrow(
      /vehicles_registration_check/,
    );
  });

  it('n’accepte qu’une annonce active par plaque, mais libère la plaque d’une annonce archivée', async () => {
    const first = await vehicle();
    await expect(vehicle()).rejects.toThrow();
    await prisma.vehicle.update({ where: { id: first.id }, data: { status: 'ARCHIVED' } });
    await expect(vehicle()).resolves.toBeDefined();
  });

  it('garde la cohérence des dates de publication et de suspension', async () => {
    const draft = await vehicle();
    await expect(
      prisma.vehicle.update({ where: { id: draft.id }, data: { status: 'PUBLISHED' } }),
    ).rejects.toThrow(/vehicles_published_check/);
    await expect(
      prisma.vehicle.update({
        where: { id: draft.id },
        data: { status: 'SUSPENDED', publishedAt: new Date() },
      }),
    ).rejects.toThrow(/vehicles_suspension_check/);
  });

  it('garde le véhicule d’une agence quand le compte qui l’a créé est supprimé', async () => {
    const manager = (await createUser(app)).user;
    const agency = await prisma.agency.create({
      data: { name: 'Bill car', phone: '+2290196000001', city: 'Cotonou', createdById: owner.id },
    });
    const created = await vehicle({
      ownerUserId: null,
      agencyId: agency.id,
      createdById: manager.id,
    });
    await prisma.user.delete({ where: { id: manager.id } });
    expect(
      (await prisma.vehicle.findUniqueOrThrow({ where: { id: created.id } })).createdById,
    ).toBeNull();
  });
});
