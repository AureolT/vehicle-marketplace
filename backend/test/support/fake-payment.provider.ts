import { randomUUID } from 'node:crypto';
import {
  type CardCollection,
  type CardSession,
  type MobileMoneyCollection,
  PaymentProvider,
  PaymentProviderError,
  type ProviderEvent,
  type PaymentStatusResult,
  type ProviderResult,
  type ProviderStatus,
  type TransferRequest,
} from '../../src/payments/payment-provider.js';

interface Operation {
  reference: string;
  kind: 'payment' | 'transfer';
  status: ProviderStatus;
  reason: string | null;
  request: MobileMoneyCollection | CardCollection | TransferRequest;
  // Montant et devise rendus par la route d'état ; par défaut, ceux demandés.
  received?: { amount: number; currency: string };
}

// Agrégateur de test : tout reste en attente jusqu'à ce que le test décide de l'issue.
export class FakePaymentProvider extends PaymentProvider {
  readonly name = 'feexpay';
  readonly operations = new Map<string, Operation>();
  private readonly byKey = new Map<string, string>();
  // Erreur levée au prochain appel d'envoi (paiement ou virement), puis oubliée.
  nextError: Error | null = null;

  clear(): void {
    this.operations.clear();
    this.byKey.clear();
    this.nextError = null;
  }

  settle(
    reference: string,
    status: ProviderStatus,
    reason: string | null = null,
    received?: { amount: number; currency: string },
  ): void {
    const operation = this.operations.get(reference);
    if (!operation) throw new Error(`Opération inconnue : ${reference}`);
    Object.assign(operation, { status, reason, received });
  }

  last(kind: Operation['kind'] = 'payment'): Operation {
    const all = [...this.operations.values()].filter((operation) => operation.kind === kind);
    if (all.length === 0) throw new Error(`Aucune opération ${kind}`);
    return all.at(-1)!;
  }

  count(kind: Operation['kind']): number {
    return [...this.operations.values()].filter((operation) => operation.kind === kind).length;
  }

  private open(
    kind: Operation['kind'],
    request: Operation['request'],
    idempotencyKey: string,
  ): Operation {
    if (this.nextError) {
      const error = this.nextError;
      this.nextError = null;
      throw error;
    }
    const known = this.byKey.get(idempotencyKey);
    if (known) return this.operations.get(known)!;
    const operation: Operation = {
      reference: randomUUID(),
      kind,
      status: 'PENDING',
      reason: null,
      request,
    };
    this.operations.set(operation.reference, operation);
    this.byKey.set(idempotencyKey, operation.reference);
    return operation;
  }

  private result(operation: Operation): ProviderResult {
    return { reference: operation.reference, status: operation.status, reason: operation.reason };
  }

  private find(reference: string, kind: Operation['kind']): Operation {
    const operation = this.operations.get(reference);
    if (operation?.kind !== kind) {
      throw new PaymentProviderError('REJECTED', 'Référence inconnue', 'NOT_FOUND');
    }
    return operation;
  }

  collectMobileMoney(request: MobileMoneyCollection): Promise<ProviderResult> {
    return Promise.resolve(this.result(this.open('payment', request, request.idempotencyKey)));
  }

  startCardPayment(request: CardCollection): Promise<CardSession> {
    const operation = this.open('payment', request, request.idempotencyKey);
    return Promise.resolve({
      ...this.result(operation),
      paymentUrl: `https://pay.example.test/${operation.reference}`,
      expiresAt: null,
    });
  }

  paymentStatus(reference: string): Promise<PaymentStatusResult> {
    const operation = this.find(reference, 'payment');
    return Promise.resolve({
      ...this.result(operation),
      amount: operation.received?.amount ?? operation.request.amount,
      currency: operation.received?.currency ?? 'XOF',
    });
  }

  sendTransfer(request: TransferRequest): Promise<ProviderResult> {
    return Promise.resolve(this.result(this.open('transfer', request, request.idempotencyKey)));
  }

  transferStatus(reference: string): Promise<ProviderResult> {
    return Promise.resolve(this.result(this.find(reference, 'transfer')));
  }

  parseWebhook(rawBody: Buffer): ProviderEvent | null {
    const body = JSON.parse(rawBody.toString()) as { reference: string; kind?: string };
    return {
      deliveryId: randomUUID(),
      event: null,
      kind: body.kind === 'transfer' ? 'transfer' : 'payment',
      reference: body.reference,
    };
  }
}
