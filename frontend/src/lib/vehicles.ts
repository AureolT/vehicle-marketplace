import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

export type Vehicle = Schemas['Vehicle'];
export type VehiclePhoto = Schemas['VehiclePhoto'];
export type CreateVehicle = Schemas['CreateVehicleRequest'];
export type PhotoView = VehiclePhoto['view'];

export const categoryLabels: Record<Vehicle['category'], string> = {
  CITY_CAR: 'Citadine',
  SEDAN: 'Berline',
  SUV: 'SUV',
  FOUR_BY_FOUR: '4×4',
  PICKUP: 'Pick-up',
  MINIBUS: 'Minibus',
  VAN: 'Utilitaire',
};

export const transmissionLabels: Record<Vehicle['transmission'], string> = {
  MANUAL: 'Manuelle',
  AUTOMATIC: 'Automatique',
};

export const fuelLabels: Record<Vehicle['fuel'], string> = {
  PETROL: 'Essence',
  DIESEL: 'Diesel',
  HYBRID: 'Hybride',
  ELECTRIC: 'Électrique',
};

export const driverOptionLabels: Record<Vehicle['driverOption'], string> = {
  WITHOUT_DRIVER: 'Sans chauffeur',
  WITH_DRIVER: 'Avec chauffeur uniquement',
  BOTH: 'Avec ou sans chauffeur, au choix du locataire',
};

export const vehicleStatusLabels: Record<Vehicle['status'], string> = {
  DRAFT: 'Brouillon',
  IN_REVIEW: 'En vérification',
  PUBLISHED: 'Publiée',
  SUSPENDED: 'Suspendue',
  ARCHIVED: 'Archivée',
};

export const photoViewLabels: Record<PhotoView, string> = {
  FRONT: 'Avant',
  BACK: 'Arrière',
  SIDE: 'Côté',
  INTERIOR: 'Intérieur',
  OTHER: 'Autre vue',
};

export const REQUIRED_VIEWS: PhotoView[] = ['FRONT', 'BACK', 'SIDE', 'INTERIOR'];
export const MAX_PHOTOS = 15;

const fcfa = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export function formatFcfa(amount: number): string {
  return `${fcfa.format(amount)} FCFA`;
}

interface Prices {
  dailyPrice: number;
  weeklyDiscountPercent?: number | null;
  monthlyDiscountPercent?: number | null;
  driverDailyPrice?: number | null;
}

// Même calcul que l'API (backend/src/vehicles/pricing.ts), pour l'aperçu affiché pendant la saisie.
export function previewTotal(prices: Prices, days: number, withDriver: boolean): number {
  const rental = days * prices.dailyPrice;
  const percent =
    days >= 28
      ? (prices.monthlyDiscountPercent ?? prices.weeklyDiscountPercent ?? 0)
      : days >= 7
        ? (prices.weeklyDiscountPercent ?? 0)
        : 0;
  const driver = withDriver ? days * (prices.driverDailyPrice ?? 0) : 0;
  return rental - Math.floor((rental * percent) / 100) + driver;
}
