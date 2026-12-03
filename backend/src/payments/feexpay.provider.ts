import { createHmac, timingSafeEqual } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { MobileNetwork } from '../generated/prisma/client.js';
import {
  type CardCollection,
  type CardSession,
  InvalidWebhookError,
  type MobileMoneyCollection,
  PaymentProvider,
  PaymentProviderError,
  type ProviderErrorKind,
  type ProviderEvent,
  type PaymentStatusResult,
  type ProviderResult,
  type ProviderStatus,
  plainText,
  type TransferRequest,
} from './payment-provider.js';

// Adaptateur de l'API v2 de FeexPay (documentation/FEEXPAY.md).

export interface FeexPayOptions {
  apiUrl: string;
  apiKey: string;
  shopId: string;
  webhookSecret: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
  now?: () => number;
}

const COLLECT_PATH: Record<MobileNetwork, string> = {
  MTN: '/api/transactions/public/requesttopay/mtn',
  MOOV: '/api/transactions/public/requesttopay/moov',
  CELTIIS: '/api/transactions/public/requesttopay/celtiis_bj',
};

const TRANSFER_ROUTE: Record<MobileNetwork, { path: string; network: string }> = {
  MTN: { path: '/api/payouts/public/transfer/global', network: 'MTN' },
  MOOV: { path: '/api/payouts/public/transfer/global', network: 'MOOV' },
  CELTIIS: { path: '/api/payouts/public/celtiis_bj', network: 'CELTIIS BJ' },
};

export const WEBHOOK_TOLERANCE_SECONDS = 300;

interface FeexPayTransaction {
  reference?: string;
  status?: string;
  amount?: number | string;
  currency?: string;
  reason?: string | null;
  payment_url?: string;
  expires_at?: string;
}

interface FeexPayError {
  statusCode?: number;
  code?: string;
  message?: string | string[];
}

// Numéro sans « + » : FeexPay attend l'indicatif suivi du numéro (229 01 97 00 00 00).
const feexPayPhone = (phone: string) => phone.replace(/^\+/, '');

export function toStatus(status: string | undefined): ProviderStatus {
  if (status === 'SUCCESSFUL') return 'SUCCEEDED';
  if (status === 'FAILED') return 'FAILED';
  return 'PENDING';
}

function errorKind(httpStatus: number, code: string, message: string): ProviderErrorKind {
  const text = `${code} ${message}`.toUpperCase();
  if (text.includes('PHONE') || text.includes('TEST_NUMBER')) return 'INVALID_PHONE';
  if (text.includes('LOW BALANCE') || text.includes('INSUFFICIENT_BALANCE')) {
    return 'INSUFFICIENT_BALANCE';
  }
  if (
    httpStatus === 401 ||
    text.includes('IP_NOT') ||
    text.includes('PAYOUT_NOT_ENABLED') ||
    text.includes('API_KEY') ||
    text.includes('SHOP') ||
    text.includes('IDEMPOTENCY_PAYLOAD_MISMATCH') ||
    text.includes('CHANNEL NOT CONFIGURED')
  ) {
    return 'CONFIGURATION';
  }
  if (
    httpStatus >= 500 ||
    httpStatus === 429 ||
    httpStatus === 409 ||
    text.includes('NETWORK_UNAVAILABLE')
  ) {
    return 'UNAVAILABLE';
  }
  return 'REJECTED';
}

// Signature HMAC-SHA256 de « {timestamp}.{delivery-id}.{corps brut} », en hexadécimal.
export function feexPaySignature(
  secret: string,
  timestamp: string,
  deliveryId: string,
  rawBody: Buffer,
): string {
  return createHmac('sha256', secret)
    .update(`${timestamp}.${deliveryId}.`)
    .update(rawBody)
    .digest('hex');
}

const header = (headers: Record<string, string | string[] | undefined>, name: string) => {
  const value = headers[name];
  return Array.isArray(value) ? value[0] : value;
};

export class FeexPayProvider extends PaymentProvider {
  readonly name = 'feexpay';
  private readonly logger = new Logger(FeexPayProvider.name);
  private readonly fetch: typeof fetch;
  private readonly now: () => number;
  private readonly sandbox: boolean;

  constructor(private readonly options: FeexPayOptions) {
    super();
    this.fetch = options.fetch ?? globalThis.fetch;
    this.now = options.now ?? Date.now;
    this.sandbox = options.apiUrl.includes('sandbox');
  }

  async collectMobileMoney(request: MobileMoneyCollection): Promise<ProviderResult> {
    const body = await this.post(COLLECT_PATH[request.network], request.idempotencyKey, {
      shop: this.options.shopId,
      amount: request.amount,
      phoneNumber: feexPayPhone(request.phone),
      first_name: plainText(request.firstName, 40),
      last_name: plainText(request.lastName, 40),
      description: plainText(request.description, 40),
      callback_info: request.callbackInfo,
    });
    return this.result(body);
  }

  async startCardPayment(request: CardCollection): Promise<CardSession> {
    const body = await this.post(
      '/api/transactions/public/requesttopay/init',
      request.idempotencyKey,
      {
        shop: this.options.shopId,
        amount: String(request.amount),
        currency: 'XOF',
        first_name: plainText(request.firstName, 40),
        last_name: plainText(request.lastName, 40),
        email: request.email,
        phoneNumber: request.phone ? feexPayPhone(request.phone) : undefined,
        city: 'Cotonou',
        zip: '00229',
        country: 'BJ',
        description: plainText(request.description, 40),
        callback_info: request.callbackInfo,
        return_url: request.returnUrl,
        cancel_url: request.cancelUrl,
      },
    );
    if (!body.payment_url) {
      throw new PaymentProviderError(
        'REJECTED',
        'Page de paiement par carte absente de la réponse.',
      );
    }
    return {
      ...this.result(body),
      paymentUrl: body.payment_url,
      expiresAt: body.expires_at ? new Date(body.expires_at) : null,
    };
  }

  // Le montant reçu est rendu par la route d'état ; sans devise, c'est celle de la boutique (XOF).
  async paymentStatus(reference: string): Promise<PaymentStatusResult> {
    const body: FeexPayTransaction = await this.get(
      `/api/transactions/public/single/status/${encodeURIComponent(reference)}`,
    );
    const amount = body.amount === undefined || body.amount === '' ? NaN : Number(body.amount);
    return {
      ...this.result(body),
      amount: Number.isFinite(amount) ? amount : null,
      currency: body.currency ? body.currency.toUpperCase() : null,
    };
  }

  async sendTransfer(request: TransferRequest): Promise<ProviderResult> {
    const route = TRANSFER_ROUTE[request.network];
    const body = await this.post(route.path, request.idempotencyKey, {
      shop: this.options.shopId,
      amount: request.amount,
      phoneNumber: feexPayPhone(request.phone),
      network: route.network,
      motif: plainText(request.motif, 30),
      callback_info: request.callbackInfo,
    });
    return this.result(body);
  }

  async transferStatus(reference: string): Promise<ProviderResult> {
    return this.result(
      await this.get(`/api/payouts/status/public/${encodeURIComponent(reference)}`),
    );
  }

  parseWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): ProviderEvent | null {
    const timestamp = header(headers, 'x-feexpay-timestamp');
    const deliveryId = header(headers, 'x-feexpay-delivery-id');
    const signatures = header(headers, 'x-feexpay-signature');
    if (!timestamp || !deliveryId || !signatures || !/^\d+$/.test(timestamp)) {
      throw new InvalidWebhookError('Signature absente.');
    }
    if (Math.abs(this.now() / 1000 - Number(timestamp)) > WEBHOOK_TOLERANCE_SECONDS) {
      throw new InvalidWebhookError('Message trop ancien.');
    }
    const expected = Buffer.from(
      feexPaySignature(this.options.webhookSecret, timestamp, deliveryId, rawBody),
    );
    const valid = signatures.split(',').some((part) => {
      const [version, value] = part.trim().split('=');
      if (version !== 'v1' || !value || value.length !== expected.length) return false;
      return timingSafeEqual(Buffer.from(value), expected);
    });
    if (!valid) throw new InvalidWebhookError('Signature invalide.');

    let payload: { reference?: unknown; type?: unknown; env?: unknown };
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as typeof payload;
    } catch {
      throw new InvalidWebhookError('Corps illisible.');
    }
    // Un message de recette ne vaut jamais pour la production.
    if (payload.env === 'sandbox' && !this.sandbox) return null;
    if (typeof payload.reference !== 'string' || payload.reference.length === 0) return null;
    const event = header(headers, 'x-feexpay-event') ?? null;
    const isTransfer = event?.startsWith('payout.') || payload.type === 'Payout';
    return {
      deliveryId,
      event,
      kind: isTransfer ? 'transfer' : 'payment',
      reference: payload.reference,
    };
  }

  private result(body: FeexPayTransaction): ProviderResult {
    if (!body.reference) {
      throw new PaymentProviderError('REJECTED', 'Référence absente de la réponse de FeexPay.');
    }
    return {
      reference: body.reference,
      status: toStatus(body.status),
      reason: body.reason || null,
    };
  }

  private post(path: string, idempotencyKey: string, body: Record<string, unknown>) {
    return this.request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(body),
    });
  }

  private get(path: string) {
    return this.request(path, { method: 'GET', headers: {} });
  }

  private async request(
    path: string,
    init: { method: string; headers: Record<string, string>; body?: string },
  ): Promise<FeexPayTransaction> {
    let response: Response;
    try {
      response = await this.fetch(`${this.options.apiUrl}${path}`, {
        ...init,
        headers: { ...init.headers, Authorization: `Bearer ${this.options.apiKey}` },
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 15_000),
      });
    } catch (error) {
      throw new PaymentProviderError(
        'UNAVAILABLE',
        `FeexPay injoignable : ${(error as Error).message}`,
      );
    }
    const text = await response.text();
    let body: FeexPayTransaction & FeexPayError & { success?: boolean } = {};
    try {
      body = text ? (JSON.parse(text) as typeof body) : {};
    } catch {
      body = { message: text.slice(0, 200) };
    }
    if (response.ok && body.success !== false) return body;

    const code = body.code ?? '';
    const message = Array.isArray(body.message) ? body.message.join(' ; ') : (body.message ?? '');
    const kind = errorKind(response.status, code, message);
    if (kind === 'CONFIGURATION') {
      this.logger.error(`FeexPay ${response.status} ${code} sur ${path} : ${message}`);
    }
    throw new PaymentProviderError(
      kind,
      `FeexPay ${response.status}${code ? ` ${code}` : ''} : ${message || 'erreur'}`,
      code || null,
    );
  }
}
