import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import {
  type CardCollection,
  type CardSession,
  InvalidWebhookError,
  type MobileMoneyCollection,
  PaymentProvider,
  PaymentProviderError,
  type ProviderEvent,
  type PaymentStatusResult,
  type ProviderResult,
  type TransferRequest,
} from './payment-provider.js';

// Simulateur local de l'agrégateur, interdit en production. Comme la recette de FeexPay, le résultat
// dépend des deux derniers chiffres du numéro : 01 échec (solde insuffisant), 02 agrégateur indisponible,
// 03 échec (délai dépassé), 04 numéro refusé, 05 réussi après 20 s, 06 refusé par le client après 20 s ;
// tout autre numéro réussit après quelques secondes. La carte passe par une page de test
// (/api/v1/payments/dev/checkout/…) où l'on choisit le résultat.

export const DEV_SETTLE_SECONDS = 5;
const SLOW_SETTLE_SECONDS = 20;
const CARD_SESSION_MINUTES = 60;
const TTL_SECONDS = 7 * 24 * 3600;

interface DevOperation {
  kind: 'payment' | 'transfer';
  amount: number;
  outcome: 'SUCCEEDED' | 'FAILED' | null;
  reason: string | null;
  settleAt: number;
  card?: { returnUrl: string; cancelUrl: string; expiresAt: number; description: string };
}

type Scenario = Pick<DevOperation, 'outcome' | 'reason'> & { delaySeconds: number };

function scenario(phone: string): Scenario {
  switch (phone.slice(-2)) {
    case '01':
      return {
        outcome: 'FAILED',
        reason: 'LOW_BALANCE_OR_PAYEE_LIMIT_REACHED_OR_NOT_ALLOWED',
        delaySeconds: 0,
      };
    case '02':
      throw new PaymentProviderError('UNAVAILABLE', 'Simulation : agrégateur indisponible (503).');
    case '03':
      return { outcome: 'FAILED', reason: 'TIMEOUT', delaySeconds: DEV_SETTLE_SECONDS };
    case '04':
      throw new PaymentProviderError(
        'INVALID_PHONE',
        'Simulation : numéro refusé.',
        'INVALID_PHONE_NUMBER',
      );
    case '05':
      return { outcome: 'SUCCEEDED', reason: null, delaySeconds: SLOW_SETTLE_SECONDS };
    case '06':
      return { outcome: 'FAILED', reason: 'PAYER_DECLINED', delaySeconds: SLOW_SETTLE_SECONDS };
    default:
      return { outcome: 'SUCCEEDED', reason: null, delaySeconds: DEV_SETTLE_SECONDS };
  }
}

export class DevelopmentPaymentProvider extends PaymentProvider {
  readonly name = 'development';

  constructor(
    private readonly redis: Redis,
    private readonly checkoutBaseUrl: string,
    private readonly now: () => number = Date.now,
  ) {
    super();
  }

  collectMobileMoney(request: MobileMoneyCollection): Promise<ProviderResult> {
    return this.create(request.idempotencyKey, () => {
      const { delaySeconds, ...result } = scenario(request.phone);
      return {
        kind: 'payment',
        amount: request.amount,
        ...result,
        settleAt: this.at(delaySeconds),
      };
    });
  }

  async startCardPayment(request: CardCollection): Promise<CardSession> {
    const result = await this.create(request.idempotencyKey, () => ({
      kind: 'payment',
      amount: request.amount,
      outcome: null,
      reason: null,
      settleAt: this.at(0),
      card: {
        returnUrl: request.returnUrl,
        cancelUrl: request.cancelUrl,
        expiresAt: this.at(CARD_SESSION_MINUTES * 60),
        description: request.description,
      },
    }));
    const operation = await this.load(result.reference);
    return {
      ...result,
      paymentUrl: `${this.checkoutBaseUrl}/${result.reference}`,
      expiresAt: operation?.card ? new Date(operation.card.expiresAt) : null,
    };
  }

  async paymentStatus(reference: string): Promise<PaymentStatusResult> {
    const result = await this.status(reference, 'payment');
    const operation = await this.load(reference);
    return { ...result, amount: operation?.amount ?? null, currency: 'XOF' };
  }

  sendTransfer(request: TransferRequest): Promise<ProviderResult> {
    return this.create(request.idempotencyKey, () => {
      const { delaySeconds, ...result } = scenario(request.phone);
      return {
        kind: 'transfer',
        amount: request.amount,
        ...result,
        settleAt: this.at(delaySeconds),
      };
    });
  }

  transferStatus(reference: string): Promise<ProviderResult> {
    return this.status(reference, 'transfer');
  }

  // Le simulateur n'envoie pas de webhook : le serveur redemande l'état lui-même.
  parseWebhook(): ProviderEvent | null {
    throw new InvalidWebhookError('Aucun webhook en simulation.');
  }

  // Page de test de la carte : ce qu'elle affiche, puis le choix du résultat.
  async cardCheckout(reference: string) {
    const operation = await this.load(reference);
    if (!operation?.card) return null;
    return {
      amount: operation.amount,
      description: operation.card.description,
      decided: operation.outcome !== null,
    };
  }

  async decideCard(reference: string, outcome: 'SUCCEEDED' | 'FAILED'): Promise<string | null> {
    const operation = await this.load(reference);
    if (!operation?.card) return null;
    if (operation.outcome === null) {
      await this.save(reference, {
        ...operation,
        outcome,
        reason: outcome === 'FAILED' ? 'CARD_DECLINED' : null,
        settleAt: this.now(),
      });
    }
    const target = outcome === 'SUCCEEDED' ? operation.card.returnUrl : operation.card.cancelUrl;
    const url = new URL(target);
    url.searchParams.set('ref', reference);
    url.searchParams.set('status', outcome === 'SUCCEEDED' ? 'SUCCESSFUL' : 'FAILED');
    return url.toString();
  }

  private at(seconds: number) {
    return this.now() + seconds * 1000;
  }

  // Même clé d'idempotence, même opération : comme l'agrégateur, un envoi répété ne crée rien.
  private async create(idempotencyKey: string, build: () => DevOperation): Promise<ProviderResult> {
    const existing = await this.redis.get(`devpay:idem:${idempotencyKey}`);
    if (existing) return this.status(existing);
    const operation = build();
    const reference = randomUUID();
    await this.save(reference, operation);
    await this.redis.set(`devpay:idem:${idempotencyKey}`, reference, 'EX', TTL_SECONDS);
    return this.status(reference);
  }

  private async status(reference: string, kind?: DevOperation['kind']): Promise<ProviderResult> {
    const operation = await this.load(reference);
    if (!operation || (kind && operation.kind !== kind)) {
      throw new PaymentProviderError(
        'REJECTED',
        'Simulation : transaction introuvable.',
        'NOT_FOUND',
      );
    }
    if (operation.card && operation.outcome === null && this.now() > operation.card.expiresAt) {
      return { reference, status: 'FAILED', reason: 'SESSION_EXPIRED' };
    }
    if (operation.outcome === null || this.now() < operation.settleAt) {
      return { reference, status: 'PENDING', reason: null };
    }
    return { reference, status: operation.outcome, reason: operation.reason };
  }

  private async load(reference: string): Promise<DevOperation | null> {
    const raw = await this.redis.get(`devpay:op:${reference}`);
    return raw ? (JSON.parse(raw) as DevOperation) : null;
  }

  private async save(reference: string, operation: DevOperation) {
    await this.redis.set(`devpay:op:${reference}`, JSON.stringify(operation), 'EX', TTL_SECONDS);
  }
}
