import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { EmailSender } from '../src/email/email-sender.js';
import { FileStorage } from '../src/files/file-storage.js';
import type { MemoryFileStorage } from '../src/files/memory-file-storage.js';
import { PaymentJobs } from '../src/payments/payment-jobs.js';
import { PaymentProvider } from '../src/payments/payment-provider.js';
import { AccountDeletionService } from '../src/personal-data/account-deletion.service.js';
import { DataExportService } from '../src/personal-data/data-export.service.js';
import { RetentionService } from '../src/personal-data/retention.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { inDays, publishedVehicle, randomPhone, verifiedRenter } from './support/bookings.js';
import { FakeEmailSender } from './support/fake-email.sender.js';
import { FakePaymentProvider } from './support/fake-payment.provider.js';
import { clearRateLimits, resetState } from './support/reset.js';
import { paidBooking } from './support/rentals.js';
import { addReview, completedBooking } from './support/reviews.js';
import { createUser, DEFAULT_PASSWORD } from './support/users.js';
import { readZip } from './support/zip.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

const DAY_MS = 24 * 3600 * 1000;
const later = (days: number) => new Date(Date.now() + days * DAY_MS);

// Mes données (CU-DON-01) : copie des données, suppression du compte, effacement et purges.
describe('Données personnelles (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let storage: MemoryFileStorage;
  let owner: Actor;
  let renter: Actor;
  let admin: Actor;
  let vehicleId: string;
  let jobs: ReturnType<typeof vi.spyOn>;
  const provider = new FakePaymentProvider();
  const mail = new FakeEmailSender();
  const http = () => request(app.getHttpServer());
  const as = (actor: Actor) => ({
    get: (path: string) => http().get(`/api/v1${path}`).set('Cookie', actor.cookie),
    post: (path: string, body: object = {}) =>
      http().post(`/api/v1${path}`).set('Cookie', actor.cookie).send(body),
    patch: (path: string, body: object) =>
      http().patch(`/api/v1${path}`).set('Cookie', actor.cookie).send(body),
  });
  const login = (identifier: string, password = DEFAULT_PASSWORD) =>
    http().post('/api/v1/auth/login').send({ identifier, password });

  // Pièce d'identité réellement présente dans le stockage.
  const storedIdentity = async (userId: string) => {
    const file = await prisma.storedFile.findFirstOrThrow({
      where: { ownerId: userId, purpose: 'IDENTITY_DOCUMENT' },
    });
    await storage.put(file.storageKey, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9]), 'image/jpeg');
    return file;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PaymentProvider)
      .useValue(provider)
      .overrideProvider(EmailSender)
      .useValue(mail)
      .compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
    storage = app.get(FileStorage) as MemoryFileStorage;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetState(app);
    owner = await createUser(app, {
      roles: ['RENTER', 'OWNER'],
      firstName: 'Koffi',
      lastName: 'Mensah',
      phone: randomPhone(),
    });
    renter = await verifiedRenter(app);
    admin = await createUser(app, { roles: ['ADMIN'], firstName: 'Mariam', lastName: 'Adjovi' });
    vehicleId = await publishedVehicle(app, { ownerUserId: owner.user.id });
    provider.clear();
    mail.clear();
    vi.restoreAllMocks();
    jobs = vi.spyOn(app.get(PaymentJobs), 'add').mockResolvedValue();
  });

  describe('copie des données', () => {
    it('prépare une archive des seules données du compte, téléchargeable 7 jours', async () => {
      const identity = await storedIdentity(renter.user.id);
      const bookingId = await paidBooking(app, provider, { renter, manager: owner, vehicleId });
      const reference = (await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } }))
        .reference;

      const requested = await as(renter).post('/users/me/data/exports').expect(202);
      expect(requested.body).toMatchObject({ status: 'PENDING', readyAt: null });
      expect(jobs).toHaveBeenCalledWith(
        'data-export',
        { exportId: requested.body.id },
        expect.anything(),
      );
      await as(renter).post('/users/me/data/exports').expect(409);

      await app.get(DataExportService).prepare(requested.body.id as string);
      const status = await as(renter).get('/users/me/data').expect(200);
      expect(status.body.latestExport).toMatchObject({ id: requested.body.id, status: 'READY' });
      const notification = await prisma.notification.findFirstOrThrow({
        where: { userId: renter.user.id, type: 'DATA_EXPORT_READY' },
      });
      expect(notification.link).toBe('/compte/donnees');

      await as(owner).get(`/users/me/data/exports/${requested.body.id}/link`).expect(404);
      const link = await as(renter)
        .get(`/users/me/data/exports/${requested.body.id}/link`)
        .expect(200);
      const key = (link.body.url as string).replace(/^memory:\/\//, '').replace(/\?.*$/, '');
      const files = readZip((await storage.get(key))!.body);
      expect(Object.keys(files)).toEqual(
        expect.arrayContaining([
          'LISEZMOI.txt',
          'donnees.json',
          `contrats/contrat-${reference}.pdf`,
        ]),
      );
      const identityPath = Object.keys(files).find((name) =>
        name.startsWith('fichiers/verifications/'),
      );
      expect(files[identityPath!]!.equals((await storage.get(identity.storageKey))!.body)).toBe(
        true,
      );
      expect(files[`contrats/contrat-${reference}.pdf`]!.subarray(0, 4).toString()).toBe('%PDF');
      const data = JSON.parse(files['donnees.json']!.toString('utf8'));
      expect(data.profil).toMatchObject({ email: renter.user.email, prenom: 'Rodrigue' });
      expect(data.reservations).toEqual([
        expect.objectContaining({ reference, role: 'locataire', autrePartie: 'Koffi M.' }),
      ]);
      expect(data.paiements).toEqual([expect.objectContaining({ statut: 'SUCCEEDED' })]);
      expect(files['donnees.json']!.toString()).not.toContain('Mensah');
      expect(files['donnees.json']!.toString()).not.toContain(owner.user.email);

      // Une demande par 24 heures ; l'archive expire et disparaît du stockage.
      await as(renter).post('/users/me/data/exports').expect(429);
      await app.get(DataExportService).sweep(later(8));
      expect(await storage.get(key)).toBeNull();
      await as(renter).get(`/users/me/data/exports/${requested.body.id}/link`).expect(404);
      const audit = await prisma.auditEvent.findMany({
        where: { targetId: renter.user.id, action: { startsWith: 'data.export.' } },
      });
      expect(audit.map((event) => event.action).sort()).toEqual([
        'data.export.downloaded',
        'data.export.ready',
        'data.export.requested',
      ]);
    });

    it('laisse l’opératrice préparer la copie d’un compte qui écrit au contact', async () => {
      const response = await as(admin)
        .post(`/admin/users/${renter.user.id}/data-export`)
        .expect(202);
      const row = await prisma.dataExport.findUniqueOrThrow({ where: { id: response.body.id } });
      expect(row).toMatchObject({ userId: renter.user.id, requestedById: admin.user.id });
      await as(owner).post(`/admin/users/${renter.user.id}/data-export`).expect(403);
      await as(admin).post(`/admin/users/${randomUUID()}/data-export`).expect(404);
    });
  });

  describe('suppression du compte', () => {
    it('est refusée tant qu’une réservation payée est à venir', async () => {
      await paidBooking(app, provider, { renter, manager: owner, vehicleId });
      for (const actor of [renter, owner]) {
        const status = await as(actor).get('/users/me/data').expect(200);
        expect(status.body.deletion).toMatchObject({
          allowed: false,
          blockers: [expect.objectContaining({ code: 'BOOKINGS' })],
          confirmation: 'PASSWORD',
        });
        const refused = await as(actor)
          .post('/users/me/data/deletion', { password: DEFAULT_PASSWORD })
          .expect(409);
        expect(refused.body).toMatchObject({ code: 'ACCOUNT_DELETION_BLOCKED' });
        expect(refused.body.message).toContain('réservation');
      }
      expect((await prisma.user.findUniqueOrThrow({ where: { id: renter.user.id } })).status).toBe(
        'ACTIVE',
      );
    });

    it('ferme le compte avec le mot de passe : sessions, annonces et demandes en attente', async () => {
      const pending = await as(renter)
        .post('/bookings', {
          vehicleId,
          startsOn: inDays(10),
          endsOn: inDays(16),
          withDriver: false,
          expectedTotalAmount: 157_500,
        })
        .expect(201);

      await as(owner).post('/users/me/data/deletion', { password: 'mauvais' }).expect(400);
      const deleted = await as(owner)
        .post('/users/me/data/deletion', { password: DEFAULT_PASSWORD })
        .expect(200);
      expect(new Date(deleted.body.erasureAfter).getTime()).toBeGreaterThan(later(29).getTime());
      expect(deleted.headers['set-cookie']?.[0]).toMatch(/^dohoun_session=;/);

      await as(owner).get('/auth/me').expect(401);
      const refused = await login(owner.user.email).expect(403);
      expect(refused.body).toMatchObject({ code: 'ACCOUNT_DELETED' });
      await http().get(`/api/v1/listings/${vehicleId}`).expect(404);
      expect(
        await prisma.booking.findUniqueOrThrow({ where: { id: pending.body.id } }),
      ).toMatchObject({ status: 'DECLINED' });
      expect(
        await prisma.notification.count({
          where: { userId: renter.user.id, type: 'BOOKING_DECLINED' },
        }),
      ).toBe(1);
      expect(
        await prisma.notification.count({
          where: { userId: owner.user.id, type: 'ACCOUNT_DELETION_REQUESTED' },
        }),
      ).toBe(1);
      expect(
        await prisma.auditEvent.count({
          where: { action: 'account.deletion.requested', targetId: owner.user.id },
        }),
      ).toBe(1);
    });

    it('retire les demandes envoyées par un locataire qui part', async () => {
      const pending = await as(renter)
        .post('/bookings', {
          vehicleId,
          startsOn: inDays(10),
          endsOn: inDays(16),
          withDriver: false,
          expectedTotalAmount: 157_500,
        })
        .expect(201);
      await as(renter).post('/users/me/data/deletion', { password: DEFAULT_PASSWORD }).expect(200);
      expect(
        await prisma.booking.findUniqueOrThrow({ where: { id: pending.body.id } }),
      ).toMatchObject({ status: 'CANCELLED', cancelledBy: 'RENTER' });
    });

    it('demande un code par e-mail à un compte Google sans mot de passe', async () => {
      const google = await createUser(app, { password: null, email: 'awa@example.com' });
      const status = await as(google).get('/users/me/data').expect(200);
      expect(status.body.deletion.confirmation).toBe('EMAIL_CODE');
      await as(google).post('/users/me/data/deletion', {}).expect(400);
      await as(google).post('/users/me/data/deletion/request-code').expect(202);
      await as(google).post('/users/me/data/deletion', { code: '000000' }).expect(400);
      await as(google)
        .post('/users/me/data/deletion', { code: mail.lastCodeFor('awa@example.com') })
        .expect(200);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: google.user.id } })).status).toBe(
        'DELETED',
      );
    });

    it('bloque le titulaire d’une agence qui a d’autres membres', async () => {
      const agency = await prisma.agency.create({
        data: { name: 'Bénin Auto', phone: randomPhone(), city: 'Cotonou', status: 'VERIFIED' },
      });
      const manager = await createUser(app, { phone: randomPhone() });
      await prisma.agencyMember.createMany({
        data: [
          { agencyId: agency.id, userId: owner.user.id, role: 'OWNER' },
          { agencyId: agency.id, userId: manager.user.id, role: 'MANAGER' },
        ],
      });
      const status = await as(owner).get('/users/me/data').expect(200);
      expect(status.body.deletion.blockers).toEqual([
        expect.objectContaining({ code: 'AGENCY_MEMBERS' }),
      ]);
    });

    it('laisse l’opératrice supprimer un compte à sa demande, puis annuler avant l’effacement', async () => {
      await as(admin).post(`/admin/users/${owner.user.id}/deletion`, { reason: 'x' }).expect(400);
      await as(admin)
        .post(`/admin/users/${owner.user.id}/deletion`, {
          reason: 'Demande par e-mail, identité vérifiée par appel',
        })
        .expect(200);
      const detail = await as(admin).get(`/admin/users/${owner.user.id}`).expect(200);
      expect(detail.body).toMatchObject({ status: 'DELETED', erasedAt: null });
      expect(detail.body.deletionRequestedAt).not.toBeNull();
      await as(admin)
        .patch(`/admin/users/${owner.user.id}/status`, { status: 'ACTIVE', reason: 'Retour' })
        .expect(409);

      await as(admin).post(`/admin/users/${owner.user.id}/deletion/cancel`).expect(204);
      await as(admin).post(`/admin/users/${owner.user.id}/deletion/cancel`).expect(409);
      await clearRateLimits(app);
      await login(owner.user.email).expect(200);
      await http().get(`/api/v1/listings/${vehicleId}`).expect(200);
    });
  });

  describe('effacement après 30 jours', () => {
    it('efface l’identité et les fichiers, garde les pièces comptables anonymisées', async () => {
      const identity = await storedIdentity(renter.user.id);
      const bookingId = await completedBooking(app, {
        vehicleId,
        renterId: renter.user.id,
        ownerUserId: owner.user.id,
        endedDaysAgo: 10,
      });
      await prisma.booking.update({
        where: { id: bookingId },
        data: { message: 'Je pars à Parakou' },
      });
      await prisma.payment.create({
        data: {
          bookingId,
          renterId: renter.user.id,
          method: 'MOBILE_MONEY',
          network: 'MTN',
          phone: renter.user.phone,
          status: 'SUCCEEDED',
          rentalAmount: 157_500,
          depositAmount: 100_000,
          feeAmount: 0,
          feeRateBps: 0,
          feesPaidBy: 'PLATFORM',
          amount: 257_500,
          provider: 'fake',
          idempotencyKey: randomUUID(),
          applied: true,
          completedAt: new Date(),
        },
      });
      await addReview(app, bookingId, 'RENTER', { authorId: renter.user.id, comment: 'Parfait' });
      const { email, phone } = renter.user;

      await as(renter).post('/users/me/data/deletion', { password: DEFAULT_PASSWORD }).expect(200);
      const deletion = app.get(AccountDeletionService);
      expect(await deletion.eraseDue(later(29))).toBe(0);
      expect(await deletion.eraseDue(later(31))).toBe(1);

      const erased = await prisma.user.findUniqueOrThrow({ where: { id: renter.user.id } });
      expect(erased).toMatchObject({
        status: 'DELETED',
        firstName: 'Ancien membre',
        lastName: '',
        phone: null,
        passwordHash: null,
      });
      expect(erased.email).not.toBe(email);
      expect(erased.erasedAt).not.toBeNull();
      expect(await storage.get(identity.storageKey)).toBeNull();
      expect(await prisma.storedFile.count({ where: { ownerId: renter.user.id } })).toBe(0);
      expect(
        await prisma.verificationRequest.count({ where: { applicantId: renter.user.id } }),
      ).toBe(0);
      expect(await prisma.session.count({ where: { userId: renter.user.id } })).toBe(0);
      const booking = await prisma.booking.findUniqueOrThrow({
        where: { id: bookingId },
        include: { payments: true },
      });
      expect(booking.message).toBeNull();
      expect(booking.payments[0]!.phone).toBe(
        `${phone!.slice(0, 4)}${'•'.repeat(phone!.length - 6)}${phone!.slice(-2)}`,
      );
      expect(booking.totalAmount).toBe(157_500);

      // Son avis reste, signé « Ancien membre » ; l'adresse et le numéro redeviennent libres.
      const reviews = await http()
        .get(`/api/v1/profiles/owners/${owner.user.id}/reviews`)
        .expect(200);
      expect(reviews.body.data).toEqual([
        expect.objectContaining({ author: 'Ancien membre', comment: 'Parfait' }),
      ]);
      await createUser(app, { email, phone });
      await as(admin).post(`/admin/users/${renter.user.id}/deletion/cancel`).expect(409);
      expect(
        await prisma.auditEvent.count({
          where: { action: 'account.erased', targetId: renter.user.id },
        }),
      ).toBe(1);
    });
  });

  describe('purges de conservation', () => {
    it('efface photos d’états des lieux, messages de litige, pièces refusées et vieux journaux', async () => {
      const old = await completedBooking(app, {
        vehicleId,
        renterId: renter.user.id,
        ownerUserId: owner.user.id,
        endedDaysAgo: 400,
      });
      const recent = await completedBooking(app, {
        vehicleId,
        renterId: renter.user.id,
        ownerUserId: owner.user.id,
        endedDaysAgo: 100,
      });
      const photo = async (bookingId: string) => {
        const inspection = await prisma.inspection.create({
          data: { bookingId, kind: 'DEPARTURE', depositAmount: 100_000 },
        });
        const storageKey = `inspections/${inspection.id}/${randomUUID()}`;
        await storage.put(storageKey, Buffer.from('photo'), 'image/jpeg');
        await prisma.inspectionFile.create({
          data: {
            inspectionId: inspection.id,
            kind: 'FRONT',
            contentType: 'image/jpeg',
            size: 5,
            sha256: randomBytes(32).toString('hex'),
            storageKey,
          },
        });
        return storageKey;
      };
      const oldPhoto = await photo(old);
      const recentPhoto = await photo(recent);

      const dispute = await prisma.dispute.create({
        data: {
          reference: 'LIT-000001',
          bookingId: old,
          openedBy: 'RENTER',
          openedById: renter.user.id,
          reason: 'DEPOSIT',
          status: 'WITHDRAWN',
          description: 'Caution retenue à tort',
          respondBy: later(-399),
          decideBy: later(-395),
          withdrawnAt: later(-390),
          messages: {
            create: [{ authorId: renter.user.id, authorRole: 'RENTER', body: 'Voici la photo' }],
          },
        },
      });

      await prisma.verificationRequest.updateMany({
        where: { applicantId: renter.user.id, kind: 'IDENTITY' },
        data: { status: 'REJECTED', rejectionReason: 'UNREADABLE', reviewedAt: later(-40) },
      });
      const rejectedFile = await storedIdentity(renter.user.id);

      await prisma.auditEvent.createMany({
        data: [
          { action: 'auth.login', actorId: renter.user.id, createdAt: later(-400) },
          { action: 'payment.succeeded', targetType: 'payment', createdAt: later(-400) },
          { action: 'auth.login', actorId: renter.user.id, createdAt: later(-100) },
        ],
      });

      const report = await app.get(RetentionService).purge();
      expect(report).toMatchObject({
        inspectionFiles: 1,
        disputeMessages: 1,
        verificationFiles: 1,
        auditEvents: 1,
      });
      expect(await storage.get(oldPhoto)).toBeNull();
      expect(await storage.get(recentPhoto)).not.toBeNull();
      expect(await storage.get(rejectedFile.storageKey)).toBeNull();
      expect(
        await prisma.dispute.findUniqueOrThrow({
          where: { id: dispute.id },
          include: { messages: true },
        }),
      ).toMatchObject({ status: 'WITHDRAWN', messages: [] });
      expect(await prisma.auditEvent.count({ where: { action: 'payment.succeeded' } })).toBe(1);
      expect(
        await prisma.auditEvent.count({ where: { action: 'auth.login', actorId: renter.user.id } }),
      ).toBe(1);
    });
  });
});
