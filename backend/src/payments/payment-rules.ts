import type { PaymentStatusResult, ProviderResult } from './payment-provider.js';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';

// Réglages de PAIEMENTS.md (« Réglages »), lus au démarrage. Ce qui en dépend est figé sur chaque
// paiement et chaque virement au moment de sa création.
export interface PaymentSettings {
  provider: Env['PAYMENT_PROVIDER'];
  cardEnabled: boolean;
  paymentFeesPaidBy: 'PLATFORM' | 'RENTER';
  payoutFeesPaidBy: 'PLATFORM' | 'BENEFICIARY';
  mobileMoneyFeeBps: number;
  payoutFeeBps: number;
  mobileMoneyMaxAmount: number;
  graceMinutes: number;
  payoutMaxAmount: number;
  maxAttempts: number;
  accountHoldHours: number;
}

export function paymentSettings(config: ConfigService<Env, true>): PaymentSettings {
  return {
    provider: config.get('PAYMENT_PROVIDER', { infer: true }),
    cardEnabled: config.get('PAYMENT_CARD_ENABLED', { infer: true }),
    paymentFeesPaidBy: config.get('PAYMENT_FEES_PAID_BY', { infer: true }),
    payoutFeesPaidBy: config.get('PAYOUT_FEES_PAID_BY', { infer: true }),
    mobileMoneyFeeBps: config.get('PAYMENT_FEE_MOBILE_MONEY_BPS', { infer: true }),
    payoutFeeBps: config.get('PAYOUT_FEE_BPS', { infer: true }),
    mobileMoneyMaxAmount: config.get('PAYMENT_MOBILE_MONEY_MAX_AMOUNT', { infer: true }),
    graceMinutes: config.get('PAYMENT_GRACE_MINUTES', { infer: true }),
    payoutMaxAmount: config.get('PAYOUT_MAX_AMOUNT', { infer: true }),
    maxAttempts: config.get('PAYOUT_MAX_ATTEMPTS', { infer: true }),
    accountHoldHours: config.get('PAYOUT_ACCOUNT_HOLD_HOURS', { infer: true }),
  };
}

// Frais de l'agrégateur en francs CFA entiers, arrondis au franc supérieur (1,5 % = 150 points de base).
export const feeOf = (amount: number, rateBps: number) => Math.ceil((amount * rateBps) / 10_000);

export type PaymentMethodChoice = 'MOBILE_MONEY' | 'CARD';

// Montant d'un paiement. Mobile Money : frais ajoutés seulement si le réglage les met à la charge du
// locataire. Carte : FeexPay ajoute lui-même ses frais sur sa page, rien n'est ajouté ici.
export function paymentAmounts(
  booking: { totalAmount: number; depositAmount: number },
  method: PaymentMethodChoice,
  settings: Pick<PaymentSettings, 'paymentFeesPaidBy' | 'mobileMoneyFeeBps'>,
) {
  const base = booking.totalAmount + booking.depositAmount;
  if (method === 'CARD') {
    return {
      rentalAmount: booking.totalAmount,
      depositAmount: booking.depositAmount,
      feeAmount: 0,
      feeRateBps: 0,
      feesPaidBy: 'RENTER' as const,
      amount: base,
    };
  }
  const feeAmount = feeOf(base, settings.mobileMoneyFeeBps);
  const renterPays = settings.paymentFeesPaidBy === 'RENTER';
  return {
    rentalAmount: booking.totalAmount,
    depositAmount: booking.depositAmount,
    feeAmount,
    feeRateBps: settings.mobileMoneyFeeBps,
    feesPaidBy: settings.paymentFeesPaidBy,
    amount: renterPays ? base + feeAmount : base,
  };
}

// Versement au bénéficiaire : commission déduite, dette rattrapée sans descendre sous zéro, frais du
// virement déduits seulement si le réglage les met à sa charge.
export function payoutAmounts(
  input: { grossAmount: number; commissionAmount: number; debtAmount: number },
  settings: Pick<PaymentSettings, 'payoutFeesPaidBy' | 'payoutFeeBps'>,
) {
  const net = input.grossAmount - input.commissionAmount;
  const withheldAmount = Math.min(Math.max(input.debtAmount, 0), net);
  const beforeFees = net - withheldAmount;
  const feeAmount = feeOf(beforeFees, settings.payoutFeeBps);
  const beneficiaryPays = settings.payoutFeesPaidBy === 'BENEFICIARY';
  return {
    grossAmount: input.grossAmount,
    commissionAmount: input.commissionAmount,
    withheldAmount,
    feeAmount,
    feeRateBps: settings.payoutFeeBps,
    feesPaidBy: settings.payoutFeesPaidBy,
    amount: Math.max(beneficiaryPays ? beforeFees - feeAmount : beforeFees, 0),
  };
}

// Découpe un montant en parts qui ne dépassent pas le plafond d'un virement, au plus égales.
export function splitAmount(total: number, max: number): number[] {
  if (total <= max) return [total];
  const parts = Math.ceil(total / max);
  const base = Math.floor(total / parts);
  return Array.from({ length: parts }, (_, index) =>
    index < total - base * parts ? base + 1 : base,
  );
}

// Montant ou devise reçus différents de l'attendu, quand l'agrégateur les donne. Une carte peut porter
// en plus les frais de la carte, payés par le client : seul un montant inférieur y est inattendu.
export function unexpectedAmount(
  payment: { amount: number; method: 'MOBILE_MONEY' | 'CARD' },
  result: ProviderResult | PaymentStatusResult,
): { amount: number; currency: string } | null {
  if (!('amount' in result) || result.amount === null) return null;
  const currency = result.currency ?? 'XOF';
  const expected =
    currency === 'XOF' &&
    (payment.method === 'CARD'
      ? result.amount >= payment.amount
      : result.amount === payment.amount);
  return expected ? null : { amount: result.amount, currency };
}
