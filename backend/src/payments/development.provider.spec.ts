import type { Redis } from 'ioredis';
import { DevelopmentPaymentProvider } from './development.provider.js';
import { PaymentProviderError } from './payment-provider.js';

function memoryRedis() {
  const store = new Map<string, string>();
  return {
    get: async (key: string) => store.get(key) ?? null,
    set: async (key: string, value: string) => {
      store.set(key, value);
      return 'OK';
    },
  } as unknown as Redis;
}

const collect = (phone: string, idempotencyKey = phone) => ({
  network: 'MTN' as const,
  phone,
  amount: 257_500,
  idempotencyKey,
  description: 'Réservation',
  callbackInfo: 'p',
  firstName: 'Rodrigue',
  lastName: 'Agossou',
});

describe('Simulateur de paiement', () => {
  let now: number;
  let provider: DevelopmentPaymentProvider;

  beforeEach(() => {
    now = Date.UTC(2026, 11, 3, 10);
    provider = new DevelopmentPaymentProvider(
      memoryRedis(),
      'http://localhost:3000/api/v1/payments/dev/checkout',
      () => now,
    );
  });

  it('confirme un paiement après quelques secondes', async () => {
    const started = await provider.collectMobileMoney(collect('+2290197000045'));
    expect(started.status).toBe('PENDING');
    now += 6000;
    await expect(provider.paymentStatus(started.reference)).resolves.toMatchObject({
      status: 'SUCCEEDED',
    });
  });

  it('suit les numéros de test de FeexPay', async () => {
    await expect(provider.collectMobileMoney(collect('+2290197000001'))).resolves.toMatchObject({
      status: 'FAILED',
      reason: 'LOW_BALANCE_OR_PAYEE_LIMIT_REACHED_OR_NOT_ALLOWED',
    });
    await expect(provider.collectMobileMoney(collect('+2290197000002'))).rejects.toMatchObject({
      kind: 'UNAVAILABLE',
    });
    await expect(
      provider.sendTransfer({ ...collect('+2290197000004'), motif: 'x' }),
    ).rejects.toBeInstanceOf(PaymentProviderError);
    const declined = await provider.collectMobileMoney(collect('+2290197000006'));
    now += 21_000;
    await expect(provider.paymentStatus(declined.reference)).resolves.toMatchObject({
      status: 'FAILED',
      reason: 'PAYER_DECLINED',
    });
  });

  it('ne crée qu’une opération par clé d’idempotence', async () => {
    const first = await provider.collectMobileMoney(collect('+2290197000045', 'cle'));
    const again = await provider.collectMobileMoney(collect('+2290197000045', 'cle'));
    expect(again.reference).toBe(first.reference);
  });

  it('laisse choisir le résultat d’un paiement par carte sur sa page de test', async () => {
    const session = await provider.startCardPayment({
      amount: 257_500,
      idempotencyKey: 'carte',
      description: 'Réservation',
      callbackInfo: 'p',
      firstName: 'A',
      lastName: 'B',
      email: 'a@example.com',
      phone: null,
      returnUrl: 'http://localhost:3000/compte/reservations/1/paiement?retour=1',
      cancelUrl: 'http://localhost:3000/compte/reservations/1/paiement?retour=0',
    });
    expect(session.paymentUrl).toBe(
      `http://localhost:3000/api/v1/payments/dev/checkout/${session.reference}`,
    );
    await expect(provider.paymentStatus(session.reference)).resolves.toMatchObject({
      status: 'PENDING',
    });
    const back = await provider.decideCard(session.reference, 'SUCCEEDED');
    expect(back).toBe(
      `http://localhost:3000/compte/reservations/1/paiement?retour=1&ref=${session.reference}&status=SUCCESSFUL`,
    );
    await expect(provider.paymentStatus(session.reference)).resolves.toMatchObject({
      status: 'SUCCEEDED',
    });
    await expect(provider.transferStatus(session.reference)).rejects.toBeInstanceOf(
      PaymentProviderError,
    );
  });

  it('fait échouer une page de carte abandonnée', async () => {
    const session = await provider.startCardPayment({
      amount: 1000,
      idempotencyKey: 'abandon',
      description: 'x',
      callbackInfo: 'p',
      firstName: 'A',
      lastName: 'B',
      email: 'a@example.com',
      phone: null,
      returnUrl: 'http://localhost:3000/r',
      cancelUrl: 'http://localhost:3000/c',
    });
    now += 61 * 60_000;
    await expect(provider.paymentStatus(session.reference)).resolves.toMatchObject({
      status: 'FAILED',
      reason: 'SESSION_EXPIRED',
    });
  });
});
