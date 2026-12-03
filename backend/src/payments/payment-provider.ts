import type { MobileNetwork } from '../generated/prisma/client.js';

// Agrégateur de paiement (PAIEMENTS.md, « Agrégateur ») : FeexPay en recette et en production, un
// simulateur en local. Les règles métier ne dépendent que de cette interface.

export type ProviderStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED';

export interface ProviderResult {
  reference: string;
  status: ProviderStatus;
  // Motif d'un échec, tel que donné par l'agrégateur (ex. LOW_BALANCE…).
  reason: string | null;
}

// État d'un paiement : avec le montant et la devise reçus, quand l'agrégateur les donne (comparés au
// montant attendu avant de confirmer la réservation).
export interface PaymentStatusResult extends ProviderResult {
  amount: number | null;
  currency: string | null;
}

export interface Person {
  firstName: string;
  lastName: string;
}

export interface MobileMoneyCollection extends Person {
  network: MobileNetwork;
  // Numéro E.164 (+229…).
  phone: string;
  amount: number;
  idempotencyKey: string;
  description: string;
  // Renvoyé tel quel par l'agrégateur : identifiant de notre tentative.
  callbackInfo: string;
}

export interface CardCollection extends Person {
  email: string;
  phone: string | null;
  amount: number;
  idempotencyKey: string;
  description: string;
  callbackInfo: string;
  returnUrl: string;
  cancelUrl: string;
}

export interface CardSession extends ProviderResult {
  paymentUrl: string;
  expiresAt: Date | null;
}

export interface TransferRequest {
  network: MobileNetwork;
  phone: string;
  amount: number;
  idempotencyKey: string;
  motif: string;
  callbackInfo: string;
}

// Message reçu de l'agrégateur : il ne fait que signaler qu'un état a changé, l'état est ensuite
// toujours redemandé à l'agrégateur.
export interface ProviderEvent {
  deliveryId: string;
  event: string | null;
  kind: 'payment' | 'transfer';
  reference: string;
}

// INVALID_PHONE : numéro refusé (pas de nouvel essai) ; UNAVAILABLE : réseau ou agrégateur indisponible
// (nouvel essai) ; INSUFFICIENT_BALANCE : solde du canal insuffisant pour un virement (attente) ;
// CONFIGURATION : clé, boutique, adresse IP ou virements non activés (alerte) ; REJECTED : autre refus.
export type ProviderErrorKind =
  'INVALID_PHONE' | 'UNAVAILABLE' | 'INSUFFICIENT_BALANCE' | 'CONFIGURATION' | 'REJECTED';

export class PaymentProviderError extends Error {
  constructor(
    readonly kind: ProviderErrorKind,
    message: string,
    readonly code: string | null = null,
  ) {
    super(message);
    this.name = 'PaymentProviderError';
  }

  get retryable(): boolean {
    return this.kind === 'UNAVAILABLE' || this.kind === 'INSUFFICIENT_BALANCE';
  }
}

export class InvalidWebhookError extends Error {}

export abstract class PaymentProvider {
  abstract readonly name: string;
  abstract collectMobileMoney(request: MobileMoneyCollection): Promise<ProviderResult>;
  abstract startCardPayment(request: CardCollection): Promise<CardSession>;
  abstract paymentStatus(reference: string): Promise<PaymentStatusResult>;
  abstract sendTransfer(request: TransferRequest): Promise<ProviderResult>;
  abstract transferStatus(reference: string): Promise<ProviderResult>;
  // Lève InvalidWebhookError si le message n'est pas authentique ; null s'il est à ignorer.
  abstract parseWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): ProviderEvent | null;
}

// L'agrégateur refuse les caractères spéciaux dans les descriptions et motifs.
export function plainText(text: string, maxLength: number): string {
  const clean = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= maxLength) return clean;
  // Coupé au dernier mot entier qui tient.
  const cut = clean.slice(0, maxLength + 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : clean.slice(0, maxLength)).trim();
}
