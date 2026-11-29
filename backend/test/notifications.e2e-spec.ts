import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { EmailSender } from '../src/email/email-sender.js';
import type { FilePurpose, User } from '../src/generated/prisma/client.js';
import { NotificationEmailQueue } from '../src/notifications/notification-email.queue.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { VerificationService } from '../src/verification/verification.service.js';
import { FakeEmailSender } from './support/fake-email.sender.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

class FlakyEmailSender extends FakeEmailSender {
  failures = 0;

  override async send(message: Parameters<EmailSender['send']>[0]): Promise<void> {
    if (this.failures > 0) {
      this.failures--;
      throw new Error('fournisseur indisponible');
    }
    await super.send(message);
  }
}

const waitFor = async (check: () => boolean | Promise<boolean>, timeoutMs = 5000) => {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('Délai dépassé');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

describe('Notifications (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let verification: VerificationService;
  const mail = new FlakyEmailSender();
  let applicant: { user: User; cookie: string };
  let admin: { user: User; cookie: string };
  const http = () => request(app.getHttpServer());

  const file = async (purpose: FilePurpose) =>
    (
      await prisma.storedFile.create({
        data: {
          ownerId: applicant.user.id,
          purpose,
          contentType: 'image/jpeg',
          size: 1024,
          sha256: randomBytes(32).toString('hex'),
          storageKey: `private/${applicant.user.id}/${randomUUID()}`,
        },
      })
    ).id;

  const submitPassport = async () =>
    verification.submit(
      applicant.user.id,
      {
        kind: 'IDENTITY',
        documentType: 'PASSPORT',
        documentExpiresOn: new Date('2035-01-01'),
        documents: [
          { role: 'FRONT', fileId: await file('IDENTITY_DOCUMENT') },
          { role: 'SELFIE', fileId: await file('SELFIE') },
        ],
      },
      {},
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailSender)
      .useValue(mail)
      .compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
    verification = app.get(VerificationService);
  });

  beforeEach(async () => {
    await resetState(app);
    mail.clear();
    mail.failures = 0;
    applicant = await createUser(app, { email: 'aicha@example.com', firstName: 'Aïcha' });
    admin = await createUser(app, { roles: ['ADMIN'] });
  });

  afterAll(async () => {
    await app.close();
  });

  it('prévient la personne dans l’application et par e-mail d’un refus, avec le motif', async () => {
    const { id } = await submitPassport();
    await verification.reject(
      admin.user.id,
      id,
      { reason: 'UNREADABLE', note: 'La photo est floue.' },
      {},
    );

    const res = await http()
      .get('/api/v1/notifications')
      .set('Cookie', applicant.cookie)
      .expect(200);
    expect(res.body.unreadCount).toBe(1);
    expect(res.body.data[0]).toMatchObject({
      type: 'VERIFICATION_REJECTED',
      title: 'Pièce d’identité refusée',
      link: '/compte/verification#identite',
      readAt: null,
    });
    expect(res.body.data[0].body).toBe(
      'Votre pièce d’identité n’a pas pu être validée. Motif : pièce illisible. « La photo est floue. » Vous pouvez envoyer une nouvelle pièce.',
    );

    await waitFor(() => mail.sent.length === 1);
    expect(mail.sent[0]).toMatchObject({
      to: 'aicha@example.com',
      subject: 'Pièce d’identité refusée',
    });
    expect(mail.sent[0]?.text).toContain('Bonjour Aïcha,');
    expect(mail.sent[0]?.text).toContain('http://localhost:3000/compte/verification#identite');
  });

  it('prévient de la validation d’une agence', async () => {
    const agency = await prisma.agency.create({
      data: {
        name: 'Bill car',
        phone: '+2290196000001',
        city: 'Cotonou',
        createdById: applicant.user.id,
        members: { create: { userId: applicant.user.id, role: 'OWNER' } },
      },
    });
    const identity = await submitPassport();
    await verification.approve(admin.user.id, identity.id, {});
    const dossier = await verification.submit(
      applicant.user.id,
      {
        kind: 'AGENCY',
        agencyId: agency.id,
        documents: [
          { role: 'RCCM', fileId: await file('AGENCY_DOCUMENT') },
          { role: 'IFU', fileId: await file('AGENCY_DOCUMENT') },
        ],
      },
      {},
    );
    await verification.approve(admin.user.id, dossier.id, {});

    const res = await http().get('/api/v1/notifications').set('Cookie', applicant.cookie);
    expect(res.body.data.map((n: { title: string }) => n.title)).toEqual([
      'Agence vérifiée',
      'Pièce d’identité vérifiée',
    ]);
    expect(res.body.data[0].link).toBe(`/compte/agences/${agency.id}#verification`);
  });

  it('ne crée aucune notification quand la décision est refusée', async () => {
    const agency = await prisma.agency.create({
      data: {
        name: 'Bill car',
        phone: '+2290196000001',
        city: 'Cotonou',
        createdById: applicant.user.id,
        members: { create: { userId: applicant.user.id, role: 'OWNER' } },
      },
    });
    await submitPassport();
    const dossier = await verification.submit(
      applicant.user.id,
      {
        kind: 'AGENCY',
        agencyId: agency.id,
        documents: [
          { role: 'RCCM', fileId: await file('AGENCY_DOCUMENT') },
          { role: 'IFU', fileId: await file('AGENCY_DOCUMENT') },
        ],
      },
      {},
    );
    await expect(verification.approve(admin.user.id, dossier.id, {})).rejects.toThrow(
      'La pièce d’identité du titulaire doit d’abord être validée.',
    );
    expect(await prisma.notification.count()).toBe(0);
  });

  it('garde la décision quand l’e-mail échoue, et le renvoie ensuite', async () => {
    mail.failures = 1;
    const { id } = await submitPassport();
    await verification.approve(admin.user.id, id, {});
    expect(await prisma.notification.count({ where: { userId: applicant.user.id } })).toBe(1);

    await waitFor(() => mail.failures === 0);
    expect(mail.sent).toHaveLength(0);

    const queue = app.get(NotificationEmailQueue);
    const notification = await prisma.notification.findFirstOrThrow();
    await expect(queue.deliver({ notificationId: notification.id })).resolves.toBeUndefined();
    expect(mail.sent).toHaveLength(1);
  });

  it('n’envoie qu’un e-mail par notification, même planifié deux fois', async () => {
    const notification = await prisma.notification.create({
      data: {
        userId: applicant.user.id,
        type: 'VERIFICATION_APPROVED',
        title: 'Permis de conduire vérifié',
        body: 'Votre permis de conduire a été validé.',
      },
    });
    const queue = app.get(NotificationEmailQueue);
    await queue.enqueue(notification.id);
    await queue.enqueue(notification.id);
    await waitFor(() => mail.sent.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(mail.sent).toHaveLength(1);
  });

  it('marque une notification comme lue, puis toutes', async () => {
    const make = (title: string) =>
      prisma.notification.create({
        data: { userId: applicant.user.id, type: 'VERIFICATION_APPROVED', title, body: '…' },
      });
    const first = await make('Une');
    await make('Deux');

    await http()
      .post(`/api/v1/notifications/${first.id}/read`)
      .set('Cookie', admin.cookie)
      .expect(404);
    await http()
      .post(`/api/v1/notifications/${first.id}/read`)
      .set('Cookie', applicant.cookie)
      .expect(204);
    const afterOne = await http().get('/api/v1/notifications').set('Cookie', applicant.cookie);
    expect(afterOne.body.unreadCount).toBe(1);

    await http().post('/api/v1/notifications/read-all').set('Cookie', applicant.cookie).expect(204);
    const afterAll = await http().get('/api/v1/notifications').set('Cookie', applicant.cookie);
    expect(afterAll.body.unreadCount).toBe(0);
    expect(afterAll.body.data.every((n: { readAt: string | null }) => n.readAt)).toBe(true);

    const mine = await http().get('/api/v1/notifications').set('Cookie', admin.cookie);
    expect(mine.body).toEqual({ data: [], nextCursor: null, unreadCount: 0 });
  });

  it('exige une session', async () => {
    await http().get('/api/v1/notifications').expect(401);
  });
});
