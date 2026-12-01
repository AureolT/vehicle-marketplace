import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import type { Prisma, VerificationKind } from '../../src/generated/prisma/client.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { addDays, localToday, toDateOnly } from '../../src/vehicles/rental-calendar.js';
import { cityId } from './cities.js';
import { createUser } from './users.js';

export const inDays = (days: number) => toDateOnly(addDays(localToday(), days));
export const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
export const randomPhone = () =>
  `+2290197${String(randomBytes(4).readUInt32BE() % 1e6).padStart(6, '0')}`;

let plateCounter = 0;

export async function verifyPerson(app: INestApplication, userId: string, kind: VerificationKind) {
  const prisma = app.get(PrismaService);
  const file = await prisma.storedFile.create({
    data: {
      ownerId: userId,
      purpose: kind === 'IDENTITY' ? 'IDENTITY_DOCUMENT' : 'DRIVER_LICENSE',
      contentType: 'image/jpeg',
      size: 10,
      sha256: randomBytes(32).toString('hex'),
      storageKey: `private/${userId}/${randomUUID()}`,
    },
  });
  await prisma.verificationRequest.create({
    data: {
      kind,
      applicantId: userId,
      documentType: kind === 'IDENTITY' ? 'PASSPORT' : 'INTERNATIONAL_DRIVER_LICENSE',
      status: 'APPROVED',
      reviewedAt: new Date(),
      documents: { create: [{ role: 'FRONT', fileId: file.id }] },
    },
  });
}

// Locataire prêt à réserver : numéro vérifié, pièce d'identité et permis validés.
export async function verifiedRenter(
  app: INestApplication,
  { identity = true, license = true }: { identity?: boolean; license?: boolean } = {},
) {
  const user = await createUser(app, {
    phone: randomPhone(),
    firstName: 'Rodrigue',
    lastName: 'Agossou',
  });
  if (identity) await verifyPerson(app, user.user.id, 'IDENTITY');
  if (license) await verifyPerson(app, user.user.id, 'DRIVER_LICENSE');
  return user;
}

// Toyota RAV4 à 25 000 FCFA par jour, 10 % à la semaine, caution 100 000, chauffeur au choix à 10 000.
export async function publishedVehicle(
  app: INestApplication,
  data: Partial<Prisma.VehicleUncheckedCreateInput> & { ownerUserId?: string | null },
) {
  const prisma = app.get(PrismaService);
  const vehicle = await prisma.vehicle.create({
    data: {
      createdById: data.ownerUserId ?? null,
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
      registrationNumber: `RB ${String(++plateCounter).padStart(4, '0')} BJ`,
      cityId: await cityId(app),
      district: 'Cadjèhoun',
      dailyPrice: 25_000,
      weeklyDiscountPercent: 10,
      depositAmount: 100_000,
      driverOption: 'BOTH',
      driverDailyPrice: 10_000,
      ...data,
    },
  });
  return vehicle.id;
}
