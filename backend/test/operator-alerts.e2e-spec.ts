import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import { OperatorAlertsService } from '../src/admin/operator-alerts.service.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { EmailSender } from '../src/email/email-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { REDIS } from '../src/redis/redis.constants.js';
import { FakeEmailSender } from './support/fake-email.sender.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const HOUR = 3600 * 1000;

// Alerte de l'opératrice (tâche 10.7) : files du tableau de bord en retard, par e-mail aux comptes ADMIN.
describe('Alerte de l’opératrice (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let alerts: OperatorAlertsService;
  const email = new FakeEmailSender();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailSender)
      .useValue(email)
      .compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
    alerts = app.get(OperatorAlertsService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetState(app);
    email.clear();
  });

  const pendingIdentity = async (applicantId: string, hoursAgo: number) =>
    prisma.verificationRequest.create({
      data: {
        kind: 'IDENTITY',
        applicantId,
        submittedAt: new Date(Date.now() - hoursAgo * HOUR),
      },
    });

  it('prévient les opératrices actives une fois, puis seulement quand la liste change', async () => {
    const admin = await createUser(app, { roles: ['ADMIN'], email: 'operatrice@example.com' });
    await createUser(app, {
      roles: ['ADMIN'],
      email: 'non-confirmee@example.com',
      emailVerified: false,
    });
    const suspended = await createUser(app, { roles: ['ADMIN'], email: 'suspendue@example.com' });
    await prisma.user.update({
      where: { id: suspended.user.id },
      data: { status: 'SUSPENDED', suspendedAt: new Date() },
    });
    const renter = await createUser(app, { email: 'aicha@example.com' });
    const other = await createUser(app, { email: 'koffi@example.com' });

    await pendingIdentity(renter.user.id, 2);
    expect(await alerts.check()).toEqual({ late: [], sent: 0 });
    expect(email.sent).toEqual([]);

    await pendingIdentity(other.user.id, 30);
    expect(await alerts.check()).toEqual({ late: ['people'], sent: 1 });
    expect(email.sent).toHaveLength(1);
    const [message] = email.sent;
    expect(message.to).toBe(admin.user.email);
    expect(message.subject).toBe('Dohoun · 1 file en retard');
    expect(message.text).toContain(
      '- Identités et permis à vérifier : 2, le plus ancien attend depuis 30 h',
    );
    expect(message.text).toMatch(/Tableau de bord : https?:\/\/[^/]+\/compte\/administration/);
    expect(message.text).not.toMatch(/aicha|koffi/);

    // Même liste : pas de nouvel e-mail avant le rappel du lendemain.
    expect(await alerts.check()).toEqual({ late: ['people'], sent: 0 });
    expect(email.sent).toHaveLength(1);

    // Une file traitée puis de nouveau en retard : nouvelle alerte.
    await prisma.verificationRequest.updateMany({
      data: { status: 'APPROVED', reviewedAt: new Date(), reviewedById: admin.user.id },
    });
    expect(await alerts.check()).toEqual({ late: [], sent: 0 });
    await pendingIdentity(renter.user.id, 26);
    expect(await alerts.check()).toEqual({ late: ['people'], sent: 1 });
    expect(email.sent).toHaveLength(2);
  });

  it('relance le lendemain si la file est toujours en retard', async () => {
    await createUser(app, { roles: ['ADMIN'], email: 'operatrice@example.com' });
    const renter = await createUser(app);
    await pendingIdentity(renter.user.id, 30);
    expect((await alerts.check()).sent).toBe(1);
    expect((await alerts.check()).sent).toBe(0);
    // Fin du délai de 24 h (la clé Redis expire).
    await app.get(REDIS).del('alerts:operator:last');
    expect((await alerts.check()).sent).toBe(1);
  });
});
