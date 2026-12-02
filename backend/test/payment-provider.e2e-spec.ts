import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { DevelopmentPaymentProvider } from '../src/payments/development.provider.js';
import { FeexPayProvider, feexPaySignature } from '../src/payments/feexpay.provider.js';
import { PaymentJobs } from '../src/payments/payment-jobs.js';
import { PaymentProvider } from '../src/payments/payment-provider.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetState } from './support/reset.js';

const SECRET = 'fxp_whsec_test_cle_de_signature';

function signedHeaders(body: string, deliveryId: string, secret = SECRET) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  return {
    'Content-Type': 'application/json',
    'x-feexpay-timestamp': timestamp,
    'x-feexpay-delivery-id': deliveryId,
    'x-feexpay-event': 'transaction.successful',
    'x-feexpay-signature': `v1=${feexPaySignature(secret, timestamp, deliveryId, Buffer.from(body))}`,
  };
}

describe('Webhook FeexPay (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let jobs: PaymentJobs;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PaymentProvider)
      .useValue(
        new FeexPayProvider({
          apiUrl: 'https://sandbox-api.feexpay.me',
          apiKey: 'test_key_x',
          shopId: 'boutique',
          webhookSecret: SECRET,
          fetch: () => Promise.reject(new Error('aucun appel réseau dans ce test')),
        }),
      )
      .compile();
    app = configureApp(moduleRef.createNestApplication({ rawBody: true })) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
    jobs = app.get(PaymentJobs);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetState(app);
    await prisma.paymentWebhookDelivery.deleteMany();
    vi.restoreAllMocks();
  });

  it('accepte un message signé, une seule fois par envoi, et déclenche une vérification', async () => {
    const add = vi.spyOn(jobs, 'add').mockResolvedValue();
    const body = '{"reference":"ref-42","status":"SUCCESSFUL","amount":257500,"type":"Paiement"}';
    const headers = signedHeaders(body, 'envoi-1');

    await http().post('/api/v1/payments/webhooks/feexpay').set(headers).send(body).expect(200, {
      received: true,
    });
    await http().post('/api/v1/payments/webhooks/feexpay').set(headers).send(body).expect(200);

    expect(await prisma.paymentWebhookDelivery.count()).toBe(1);
    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith('provider-event', { kind: 'payment', reference: 'ref-42' });
  });

  it('refuse un message mal signé ou modifié (401)', async () => {
    const add = vi.spyOn(jobs, 'add').mockResolvedValue();
    const body = '{"reference":"ref-42","status":"SUCCESSFUL"}';
    await http()
      .post('/api/v1/payments/webhooks/feexpay')
      .set(signedHeaders(body, 'envoi-2', 'fxp_whsec_autre'))
      .send(body)
      .expect(401);
    await http()
      .post('/api/v1/payments/webhooks/feexpay')
      .set(signedHeaders(body, 'envoi-3'))
      .send(body.replace('ref-42', 'ref-43'))
      .expect(401);
    await http()
      .post('/api/v1/payments/webhooks/feexpay')
      .set('Content-Type', 'application/json')
      .send(body)
      .expect(401);
    expect(add).not.toHaveBeenCalled();
    expect(await prisma.paymentWebhookDelivery.count()).toBe(0);
  });

  it('ne connaît que l’agrégateur configuré', async () => {
    await http().post('/api/v1/payments/webhooks/kkiapay').send({}).expect(404);
  });
});

describe('Simulateur : page de paiement par carte (e2e)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('affiche le montant puis renvoie vers le site avec le résultat', async () => {
    const provider = app.get(PaymentProvider);
    expect(provider).toBeInstanceOf(DevelopmentPaymentProvider);
    const session = await provider.startCardPayment({
      amount: 257_500,
      idempotencyKey: crypto.randomUUID(),
      description: 'Réservation DH-7K3M9QX2',
      callbackInfo: 'p',
      firstName: 'Aïcha',
      lastName: 'Dossou',
      email: 'aicha@example.com',
      phone: null,
      returnUrl: 'http://localhost:3000/compte/reservations/1/paiement',
      cancelUrl: 'http://localhost:3000/compte/reservations/1/paiement?echec=1',
    });

    const page = await http().get(`/api/v1/payments/dev/checkout/${session.reference}`).expect(200);
    expect(page.text).toMatch(/257\s500 FCFA/);
    const res = await http()
      .post(`/api/v1/payments/dev/checkout/${session.reference}`)
      .type('form')
      .send({ result: 'FAILED' })
      .expect(303);
    expect(res.headers.location).toBe(
      `http://localhost:3000/compte/reservations/1/paiement?echec=1&ref=${session.reference}&status=FAILED`,
    );
    await expect(provider.paymentStatus(session.reference)).resolves.toMatchObject({
      status: 'FAILED',
    });
    await http().get('/api/v1/payments/dev/checkout/inconnue').expect(404);
    await http().post('/api/v1/payments/webhooks/development').send({}).expect(404);
  });
});
