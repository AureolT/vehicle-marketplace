import { FeexPayProvider, feexPaySignature } from './feexpay.provider.js';
import { InvalidWebhookError, PaymentProviderError } from './payment-provider.js';

// Vecteur de test officiel de la signature (docs.feexpay.me, section Webhook ; FEEXPAY.md).
const OFFICIAL = {
  secret: 'fxp_whsec_test_9vQ2kXr7LmN4pT8wZ1yB6cD3fH5jK0sA',
  timestamp: '1762790400',
  deliveryId: '9b2f6c1e-4d7a-4b8e-a1c3-5e6f7a8b9c0d',
  body: '{"reference":"1e636dff-6b81-499e-bf8b-64b4a07a02a8","status":"SUCCESSFUL","amount":250}',
  signature: 'eea4da5dab69a92b2daf07af713c0a474b7bcc1fdaf5b4bea38ff22b63300664',
};

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: Record<string, unknown> | null;
}

function setup(
  replies: { status?: number; body: unknown }[],
  apiUrl = 'https://api-v2.feexpay.me',
) {
  const calls: Call[] = [];
  const fetch = vi.fn(
    async (url: string, init?: { method?: string; headers?: object; body?: string }) => {
      calls.push({
        url,
        method: init?.method ?? 'GET',
        headers: init?.headers as Record<string, string>,
        body: init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : null,
      });
      const reply = replies.shift() ?? { body: {} };
      return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200 });
    },
  );
  const provider = new FeexPayProvider({
    apiUrl,
    apiKey: 'fp_cle',
    shopId: 'boutique-1',
    webhookSecret: OFFICIAL.secret,
    fetch: fetch as unknown as typeof globalThis.fetch,
    now: () => Number(OFFICIAL.timestamp) * 1000 + 30_000,
  });
  return { provider, calls };
}

const signed = (overrides: Record<string, string> = {}) => ({
  'x-feexpay-timestamp': OFFICIAL.timestamp,
  'x-feexpay-delivery-id': OFFICIAL.deliveryId,
  'x-feexpay-event': 'transaction.successful',
  'x-feexpay-signature': `v1=${OFFICIAL.signature}`,
  ...overrides,
});

describe('Adaptateur FeexPay', () => {
  it('demande un paiement MTN avec la clé, la boutique et la clé d’idempotence', async () => {
    const { provider, calls } = setup([
      { body: { reference: 'ref-1', status: 'PENDING', message: 'Accepted' } },
    ]);
    await expect(
      provider.collectMobileMoney({
        network: 'MTN',
        phone: '+2290197000000',
        amount: 257_500,
        idempotencyKey: '3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c',
        description: 'Réservation DH-7K3M9QX2 · Toyota RAV4',
        callbackInfo: 'paiement-1',
        firstName: 'Rodrigue',
        lastName: 'Agossou',
      }),
    ).resolves.toEqual({ reference: 'ref-1', status: 'PENDING', reason: null });
    expect(calls[0]).toMatchObject({
      url: 'https://api-v2.feexpay.me/api/transactions/public/requesttopay/mtn',
      method: 'POST',
      headers: {
        Authorization: 'Bearer fp_cle',
        'Idempotency-Key': '3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c',
      },
      body: {
        shop: 'boutique-1',
        amount: 257_500,
        phoneNumber: '2290197000000',
        description: 'Reservation DH 7K3M9QX2 Toyota RAV4',
        callback_info: 'paiement-1',
      },
    });
  });

  it('choisit la route du réseau, y compris pour les virements Celtiis', async () => {
    const { provider, calls } = setup([
      { body: { reference: 'a', status: 'PENDING' } },
      { body: { reference: 'b', status: 'PENDING' } },
      { body: { reference: 'c', status: 'PENDING' } },
    ]);
    const base = {
      phone: '+2290197000000',
      amount: 1000,
      idempotencyKey: 'k',
      motif: 'Remboursement DH-1 · location annulée',
      callbackInfo: 'v',
    };
    await provider.sendTransfer({ ...base, network: 'MOOV' });
    await provider.sendTransfer({ ...base, network: 'CELTIIS' });
    await provider.collectMobileMoney({
      ...base,
      network: 'CELTIIS',
      description: 'x',
      firstName: 'A',
      lastName: 'B',
    });
    expect(
      calls.map((call) => [call.url.replace('https://api-v2.feexpay.me', ''), call.body?.network]),
    ).toEqual([
      ['/api/payouts/public/transfer/global', 'MOOV'],
      ['/api/payouts/public/celtiis_bj', 'CELTIIS BJ'],
      ['/api/transactions/public/requesttopay/celtiis_bj', undefined],
    ]);
    expect(calls[0]?.body?.motif).toBe('Remboursement DH 1 location');
  });

  it('traduit les états de FeexPay', async () => {
    const { provider, calls } = setup([
      { body: { reference: 'r', status: 'SUCCESSFUL', reason: '' } },
      {
        body: {
          reference: 'r',
          status: 'FAILED',
          reason: 'LOW_BALANCE_OR_PAYEE_LIMIT_REACHED_OR_NOT_ALLOWED',
        },
      },
      { body: { reference: 'r', status: 'IN PENDING STATE' } },
    ]);
    await expect(provider.paymentStatus('r')).resolves.toMatchObject({
      status: 'SUCCEEDED',
      reason: null,
    });
    await expect(provider.paymentStatus('r')).resolves.toMatchObject({
      status: 'FAILED',
      reason: 'LOW_BALANCE_OR_PAYEE_LIMIT_REACHED_OR_NOT_ALLOWED',
    });
    await expect(provider.transferStatus('r')).resolves.toMatchObject({ status: 'PENDING' });
    expect(calls.map((call) => call.url)).toEqual([
      'https://api-v2.feexpay.me/api/transactions/public/single/status/r',
      'https://api-v2.feexpay.me/api/transactions/public/single/status/r',
      'https://api-v2.feexpay.me/api/payouts/status/public/r',
    ]);
  });

  it.each([
    [400, { code: 'INVALID_PHONE_NUMBER', message: 'Numéro invalide' }, 'INVALID_PHONE', false],
    [400, { message: 'Low Balance' }, 'INSUFFICIENT_BALANCE', true],
    [
      503,
      { code: 'NETWORK_UNAVAILABLE', message: 'Network under maintenance' },
      'UNAVAILABLE',
      true,
    ],
    [409, { code: 'IDEMPOTENCY_IN_PROGRESS' }, 'UNAVAILABLE', true],
    [403, { code: 'IP_NOT_ALLOWED', message: 'IP non autorisée' }, 'CONFIGURATION', false],
    [401, { code: 'UNAUTHORIZED' }, 'CONFIGURATION', false],
    [400, { message: ['amount must be a number'] }, 'REJECTED', false],
  ])('classe une erreur %i %o', async (status, body, kind, retryable) => {
    const { provider } = setup([{ status, body }]);
    const error = await provider.paymentStatus('r').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(PaymentProviderError);
    expect(error).toMatchObject({ kind, retryable });
  });

  it('rend le montant reçu par la route d’état, et la devise de la boutique par défaut', async () => {
    const { provider } = setup([
      { body: { reference: 'r', status: 'SUCCESSFUL', amount: '257500' } },
      { body: { reference: 'r', status: 'SUCCESSFUL', amount: 1000, currency: 'eur' } },
      { body: { reference: 'r', status: 'PENDING' } },
    ]);
    await expect(provider.paymentStatus('r')).resolves.toMatchObject({
      status: 'SUCCEEDED',
      amount: 257_500,
      currency: null,
    });
    await expect(provider.paymentStatus('r')).resolves.toMatchObject({
      amount: 1000,
      currency: 'EUR',
    });
    await expect(provider.paymentStatus('r')).resolves.toMatchObject({ amount: null });
  });

  it('prépare un paiement par carte et rend l’adresse de la page FeexPay', async () => {
    const { provider, calls } = setup([
      {
        body: {
          reference: 'ZYzcn5VhSYJ1',
          status: 'PENDING',
          payment_url: 'https://checkout.feexpay.me/checkout/card-details?ref=ZYzcn5VhSYJ1',
          expires_at: '2026-12-05T19:11:20.182Z',
        },
      },
    ]);
    const session = await provider.startCardPayment({
      amount: 257_500,
      idempotencyKey: 'k',
      description: 'Réservation',
      callbackInfo: 'p',
      firstName: 'Aïcha',
      lastName: 'Dossou',
      email: 'aicha@example.com',
      phone: '+2290197000000',
      returnUrl: 'https://dohoun.bj/retour',
      cancelUrl: 'https://dohoun.bj/annulation',
    });
    expect(session).toEqual({
      reference: 'ZYzcn5VhSYJ1',
      status: 'PENDING',
      reason: null,
      paymentUrl: 'https://checkout.feexpay.me/checkout/card-details?ref=ZYzcn5VhSYJ1',
      expiresAt: new Date('2026-12-05T19:11:20.182Z'),
    });
    expect(calls[0]?.body).toMatchObject({
      amount: '257500',
      currency: 'XOF',
      country: 'BJ',
      first_name: 'Aicha',
      return_url: 'https://dohoun.bj/retour',
    });
  });

  it('signe comme le vecteur de test officiel', () => {
    expect(
      feexPaySignature(
        OFFICIAL.secret,
        OFFICIAL.timestamp,
        OFFICIAL.deliveryId,
        Buffer.from(OFFICIAL.body),
      ),
    ).toBe(OFFICIAL.signature);
  });

  it('accepte un webhook signé, y compris pendant un renouvellement du secret', () => {
    const { provider } = setup([]);
    const body = Buffer.from(OFFICIAL.body);
    expect(provider.parseWebhook(body, signed())).toEqual({
      deliveryId: OFFICIAL.deliveryId,
      event: 'transaction.successful',
      kind: 'payment',
      reference: '1e636dff-6b81-499e-bf8b-64b4a07a02a8',
    });
    expect(
      provider.parseWebhook(
        body,
        signed({ 'x-feexpay-signature': `v1=${'0'.repeat(64)}, v1=${OFFICIAL.signature}` }),
      ),
    ).not.toBeNull();
    expect(
      provider.parseWebhook(body, signed({ 'x-feexpay-event': 'payout.successful' }))?.kind,
    ).toBe('transfer');
  });

  it('refuse un webhook mal signé, modifié, trop ancien ou sans signature', () => {
    const { provider } = setup([]);
    const body = Buffer.from(OFFICIAL.body);
    expect(() =>
      provider.parseWebhook(body, signed({ 'x-feexpay-signature': `v1=${'a'.repeat(64)}` })),
    ).toThrow(InvalidWebhookError);
    expect(() =>
      provider.parseWebhook(Buffer.from(OFFICIAL.body.replace('250', '251')), signed()),
    ).toThrow(InvalidWebhookError);
    expect(() =>
      provider.parseWebhook(body, signed({ 'x-feexpay-timestamp': '1762780000' })),
    ).toThrow(/trop ancien/);
    expect(() => provider.parseWebhook(body, {})).toThrow(InvalidWebhookError);
  });

  it('ignore en production un message de la recette', () => {
    const { provider } = setup([]);
    const body = Buffer.from('{"env":"sandbox","reference":"r","status":"SUCCESSFUL"}');
    const headers = signed({
      'x-feexpay-signature': `v1=${feexPaySignature(OFFICIAL.secret, OFFICIAL.timestamp, OFFICIAL.deliveryId, body)}`,
    });
    expect(provider.parseWebhook(body, headers)).toBeNull();
    const sandbox = setup([], 'https://sandbox-api.feexpay.me').provider;
    expect(sandbox.parseWebhook(body, headers)).toMatchObject({ reference: 'r' });
  });
});
