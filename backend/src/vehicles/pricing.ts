import type { DriverOption } from '../generated/prisma/client.js';

export const PRICING_POLICY = {
  weeklyFromDays: 7,
  monthlyFromDays: 28,
} as const;

export interface VehiclePrices {
  dailyPrice: number;
  weeklyDiscountPercent: number | null;
  monthlyDiscountPercent: number | null;
  depositAmount: number;
  driverOption: DriverOption;
  driverDailyPrice: number | null;
}

export interface Quote {
  days: number;
  rentalAmount: number;
  discountPercent: number;
  discountAmount: number;
  driverAmount: number;
  totalAmount: number;
  depositAmount: number;
}

export class PricingError extends Error {}

// Montants en francs CFA entiers. La réduction s'applique au prix de la location seulement (pas au
// chauffeur) et est arrondie à l'unité inférieure ; sans réduction au mois, celle de la semaine s'applique.
// La caution est indiquée à part : elle ne fait jamais partie du prix.
export function quote(prices: VehiclePrices, days: number, withDriver: boolean): Quote {
  if (!Number.isInteger(days) || days < 1) throw new PricingError('durée invalide');
  if (withDriver && prices.driverOption === 'WITHOUT_DRIVER') {
    throw new PricingError('ce véhicule se loue sans chauffeur');
  }
  if (!withDriver && prices.driverOption === 'WITH_DRIVER') {
    throw new PricingError('ce véhicule se loue avec chauffeur');
  }

  const rentalAmount = days * prices.dailyPrice;
  const discountPercent =
    days >= PRICING_POLICY.monthlyFromDays
      ? (prices.monthlyDiscountPercent ?? prices.weeklyDiscountPercent ?? 0)
      : days >= PRICING_POLICY.weeklyFromDays
        ? (prices.weeklyDiscountPercent ?? 0)
        : 0;
  const discountAmount = Math.floor((rentalAmount * discountPercent) / 100);
  const driverAmount = withDriver ? days * (prices.driverDailyPrice ?? 0) : 0;

  return {
    days,
    rentalAmount,
    discountPercent,
    discountAmount,
    driverAmount,
    totalAmount: rentalAmount - discountAmount + driverAmount,
    depositAmount: prices.depositAmount,
  };
}
