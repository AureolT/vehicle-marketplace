import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  VEHICLE_EXPIRY_QUEUE,
  VEHICLE_EXPIRY_SCHEDULE,
  VehicleExpiryScheduler,
} from '../src/vehicles/vehicle-expiry.scheduler.js';
import { VehicleExpiryService } from '../src/vehicles/vehicle-expiry.service.js';
import { cityId } from './support/cities.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(512, 1)]);
const day = (offset: number, from = new Date()) => {
  const date = new Date(from.toISOString().slice(0, 10));
  date.setUTCDate(date.getUTCDate() + offset);
  return date;
};
const iso = (date: Date) => date.toISOString().slice(0, 10);

let cotonouId: string;
describe('Échéances des documents du véhicule (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let expiries: VehicleExpiryService;
  let owner: Awaited<ReturnType<typeof createUser>>;
  let admin: Awaited<ReturnType<typeof createUser>>;
  let plates = 0;
  const http = () => request(app.getHttpServer());

  const storedFile = (ownerId: string) =>
    prisma.storedFile.create({
      data: {
        ownerId,
        purpose: 'VEHICLE_DOCUMENT',
        contentType: 'image/jpeg',
        size: 10,
        sha256: randomBytes(32).toString('hex'),
        storageKey: `private/${ownerId}/${randomUUID()}`,
      },
    });

  // Annonce publiée avec un dossier « Véhicule » validé aux dates indiquées.
  const publishedVehicle = async (
    insurance: Date,
    inspection: Date,
    owner_: { ownerUserId?: string | null; agencyId?: string } = {},
  ) => {
    const vehicle = await prisma.vehicle.create({
      data: {
        ownerUserId: owner_.agencyId ? null : (owner_.ownerUserId ?? owner.user.id),
        agencyId: owner_.agencyId ?? null,
        createdById: owner.user.id,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        category: 'SUV',
        make: 'Toyota',
        model: 'RAV4',
        year: 2019,
        transmission: 'AUTOMATIC',
        fuel: 'PETROL',
        seats: 5,
        airConditioning: true,
        color: 'Gris',
        registrationNumber: `AB ${1000 + plates++} RB`,
        cityId: cotonouId,
        district: 'Fidjrossè',
        dailyPrice: 35000,
        depositAmount: 200000,
        driverOption: 'WITHOUT_DRIVER',
      },
    });
    const file = await storedFile(owner.user.id);
    await prisma.verificationRequest.create({
      data: {
        kind: 'VEHICLE',
        applicantId: owner.user.id,
        vehicleId: vehicle.id,
        status: 'APPROVED',
        reviewedAt: new Date(),
        insuranceExpiresOn: insurance,
        inspectionExpiresOn: inspection,
        documents: {
          create: [
            { role: 'REGISTRATION_CERTIFICATE', fileId: file.id },
            { role: 'INSURANCE', fileId: file.id },
            { role: 'TECHNICAL_INSPECTION', fileId: file.id },
          ],
        },
      },
    });
    return vehicle.id;
  };

  const renewalBody = async (insurance = day(365), inspection = day(300)) => {
    const upload = async () =>
      (
        await http()
          .post('/api/v1/files')
          .set('Cookie', owner.cookie)
          .field('purpose', 'VEHICLE_DOCUMENT')
          .attach('file', JPEG, 'document.jpg')
          .expect(201)
      ).body.id as string;
    return {
      insuranceExpiresOn: iso(insurance),
      inspectionExpiresOn: iso(inspection),
      documents: [
        { role: 'REGISTRATION_CERTIFICATE', fileId: await upload() },
        { role: 'INSURANCE', fileId: await upload() },
        { role: 'TECHNICAL_INSPECTION', fileId: await upload() },
      ],
    };
  };

  const renew = async (vehicleId: string, status: number) =>
    http()
      .post(`/api/v1/vehicles/${vehicleId}/documents`)
      .set('Cookie', owner.cookie)
      .send(await renewalBody())
      .expect(status);

  const pendingId = async (vehicleId: string) =>
    (await prisma.verificationRequest.findFirstOrThrow({ where: { vehicleId, status: 'PENDING' } }))
      .id;

  const vehicleOf = (id: string) => prisma.vehicle.findUniqueOrThrow({ where: { id } });
  const titles = async (userId = owner.user.id) =>
    (await prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } })).map(
      (notification) => notification.title,
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    cotonouId = await cityId(app);
    prisma = app.get(PrismaService);
    expiries = app.get(VehicleExpiryService);
  });

  beforeEach(async () => {
    await resetState(app);
    owner = await createUser(app, { roles: ['RENTER', 'OWNER'] });
    admin = await createUser(app, { roles: ['ADMIN'] });
    const identityFile = await prisma.storedFile.create({
      data: {
        ownerId: owner.user.id,
        purpose: 'IDENTITY_DOCUMENT',
        contentType: 'image/jpeg',
        size: 10,
        sha256: randomBytes(32).toString('hex'),
        storageKey: `private/${owner.user.id}/${randomUUID()}`,
      },
    });
    await prisma.verificationRequest.create({
      data: {
        kind: 'IDENTITY',
        applicantId: owner.user.id,
        documentType: 'PASSPORT',
        status: 'APPROVED',
        reviewedAt: new Date(),
        documents: { create: [{ role: 'FRONT', fileId: identityFile.id }] },
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('prévient une seule fois, 30 jours avant l’échéance de chaque document', async () => {
    await publishedVehicle(day(30), day(200));
    await publishedVehicle(day(31), day(200));

    expect(await expiries.run()).toEqual({ reminders: 1, suspensions: 0 });
    expect(await expiries.run()).toEqual({ reminders: 0, suspensions: 0 });
    expect(await titles()).toEqual(['L’assurance de votre Toyota RAV4 expire bientôt']);
    const notification = await prisma.notification.findFirstOrThrow();
    expect(notification.type).toBe('VEHICLE_DOCUMENT_EXPIRING');
    expect(notification.link).toMatch(/^\/compte\/vehicules\/.+#documents$/);
  });

  it('suspend l’annonce le lendemain de l’échéance et retire ses photos du public', async () => {
    const id = await publishedVehicle(day(100), day(-1));
    const photo = await prisma.vehiclePhoto.create({
      data: {
        vehicleId: id,
        view: 'FRONT',
        position: 0,
        contentType: 'image/jpeg',
        size: 10,
        storageKey: `vehicles/${id}/${randomUUID()}`,
      },
    });

    expect(await expiries.run()).toEqual({ reminders: 0, suspensions: 1 });
    const vehicle = await vehicleOf(id);
    expect(vehicle.status).toBe('SUSPENDED');
    expect(vehicle.suspensionReason).toMatch(/^La visite technique a expiré le /);
    expect(await titles()).toEqual(['Annonce suspendue']);
    expect(await prisma.auditEvent.count({ where: { action: 'vehicle.suspended' } })).toBe(1);
    await http().get(`/api/v1/vehicle-photos/${photo.id}`).expect(404);
    expect(await expiries.run()).toEqual({ reminders: 0, suspensions: 0 });
  });

  it('ne suspend pas une annonce dont le document expire aujourd’hui', async () => {
    const id = await publishedVehicle(day(0), day(200));
    await expiries.run();
    expect((await vehicleOf(id)).status).toBe('PUBLISHED');
  });

  it('prévient le titulaire et le gérant pour un véhicule d’agence', async () => {
    const manager = await createUser(app);
    const agency = await prisma.agency.create({
      data: {
        name: 'Bill car',
        phone: '+2290196000001',
        city: 'Cotonou',
        status: 'VERIFIED',
        createdById: owner.user.id,
        members: {
          create: [
            { userId: owner.user.id, role: 'OWNER' },
            { userId: owner.user.id, role: 'MANAGER' },
            { userId: manager.user.id, role: 'MANAGER' },
          ],
        },
      },
    });
    await publishedVehicle(day(10), day(10), { agencyId: agency.id });
    expect(await expiries.run()).toEqual({ reminders: 2, suspensions: 0 });
    expect(await titles()).toHaveLength(2);
    expect(await titles(manager.user.id)).toEqual([
      'L’assurance de votre Toyota RAV4 expire bientôt',
      'La visite technique de votre Toyota RAV4 expire bientôt',
    ]);
  });

  it('renouvelle les documents d’une annonce publiée sans la retirer du public', async () => {
    const id = await publishedVehicle(day(20), day(200));
    const res = await renew(id, 200);
    expect(res.body.pendingRequest).not.toBeNull();
    expect((await vehicleOf(id)).status).toBe('PUBLISHED');
    await renew(id, 409);

    await http()
      .post(`/api/v1/admin/verifications/${await pendingId(id)}/approve`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect((await vehicleOf(id)).status).toBe('PUBLISHED');
    const documents = await http()
      .get(`/api/v1/vehicles/${id}/documents`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(documents.body).toMatchObject({
      insuranceExpiresOn: iso(day(365)),
      pendingRequest: null,
    });
    expect(await titles()).toEqual(['Documents mis à jour']);
  });

  it('republie une annonce suspendue quand ses documents à jour sont validés', async () => {
    const id = await publishedVehicle(day(-3), day(200));
    await expiries.run();
    await renew(id, 200);
    await http()
      .post(`/api/v1/admin/verifications/${await pendingId(id)}/approve`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(await vehicleOf(id)).toMatchObject({
      status: 'PUBLISHED',
      suspendedAt: null,
      suspensionReason: null,
    });
    expect(await titles()).toEqual(['Annonce suspendue', 'Annonce de nouveau en ligne']);
  });

  it('laisse l’annonce suspendue si les documents à jour sont refusés', async () => {
    const id = await publishedVehicle(day(-3), day(200));
    await expiries.run();
    await renew(id, 200);
    await http()
      .post(`/api/v1/admin/verifications/${await pendingId(id)}/reject`)
      .set('Cookie', admin.cookie)
      .send({ reason: 'UNREADABLE' })
      .expect(200);
    expect((await vehicleOf(id)).status).toBe('SUSPENDED');
    const last = await prisma.notification.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
    expect(last.title).toBe('Documents à corriger');
    expect(last.body).toMatch(/L’annonce reste suspendue\.$/);
  });

  it('refuse de valider des documents expirés depuis leur envoi', async () => {
    const id = await publishedVehicle(day(20), day(200));
    await renew(id, 200);
    await prisma.verificationRequest.update({
      where: { id: await pendingId(id) },
      data: { insuranceExpiresOn: day(-1) },
    });
    const res = await http()
      .post(`/api/v1/admin/verifications/${await pendingId(id)}/approve`)
      .set('Cookie', admin.cookie)
      .expect(409);
    expect(res.body.message).toBe('Les documents de ce dossier ont expiré depuis leur envoi.');
  });

  it('réserve le renouvellement aux annonces publiées ou suspendues', async () => {
    const id = await publishedVehicle(day(20), day(200));
    await prisma.vehicle.update({ where: { id }, data: { status: 'DRAFT' } });
    await renew(id, 409);
  });

  it('planifie le contrôle chaque jour à 6 h, heure du Bénin', async () => {
    await app.get(VehicleExpiryScheduler).onModuleInit();
    const connection = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
    const queue = new Queue(VEHICLE_EXPIRY_QUEUE, { connection });
    try {
      const scheduler = await queue.getJobScheduler('daily-check');
      expect(scheduler).toMatchObject({
        pattern: VEHICLE_EXPIRY_SCHEDULE.pattern,
        tz: VEHICLE_EXPIRY_SCHEDULE.tz,
      });
    } finally {
      await queue.close();
      await connection.quit();
    }
  });
});
