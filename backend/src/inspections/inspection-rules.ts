import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { departureOf } from '../bookings/booking-rules.js';

// Règles d'ETATS_DES_LIEUX.md. Les délais sont des réglages lus au démarrage.
export const INSPECTION_POLICY = {
  requiredViews: [
    'FRONT',
    'BACK',
    'LEFT',
    'RIGHT',
    'DASHBOARD',
    'INTERIOR_FRONT',
    'INTERIOR_BACK',
    'TRUNK',
  ] as const,
  maxExtraPhotos: 12,
  maxDamages: 20,
  commentMaxLength: 500,
  maxOdometerKm: 2_000_000,
} as const;

export type RequiredView = (typeof INSPECTION_POLICY.requiredViews)[number];

export interface InspectionSettings {
  opensDaysBefore: number;
  notProvidedAfterHour: number;
  returnResponseHours: number;
  returnDeadlineHours: number;
}

export function inspectionSettings(config: ConfigService<Env, true>): InspectionSettings {
  return {
    opensDaysBefore: config.get('INSPECTION_OPENS_DAYS_BEFORE', { infer: true }),
    notProvidedAfterHour: config.get('VEHICLE_NOT_PROVIDED_AFTER_HOUR', { infer: true }),
    returnResponseHours: config.get('RETURN_RESPONSE_HOURS', { infer: true }),
    returnDeadlineHours: config.get('RETURN_INSPECTION_DEADLINE_HOURS', { infer: true }),
  };
}

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

// Fin de la location : minuit (heure du Bénin) à la fin du dernier jour.
export const rentalEndOf = (endsOn: Date) => new Date(departureOf(endsOn).getTime() + DAY_MS);

// L'état des lieux de départ s'ouvre la veille du départ à minuit et se ferme à la fin du dernier jour.
export function departureWindow(
  booking: { startsOn: Date; endsOn: Date },
  settings: Pick<InspectionSettings, 'opensDaysBefore'>,
) {
  return {
    opensAt: new Date(departureOf(booking.startsOn).getTime() - settings.opensDaysBefore * DAY_MS),
    closesAt: rentalEndOf(booking.endsOn),
  };
}

// L'état des lieux de retour s'ouvre au démarrage de la location (retour anticipé possible) et se ferme
// au délai après la fin, quand la location est close automatiquement.
export function returnWindow(
  booking: { startedAt: Date | null; startsOn: Date; endsOn: Date },
  settings: Pick<InspectionSettings, 'returnDeadlineHours'>,
) {
  return {
    opensAt: booking.startedAt ?? departureOf(booking.startsOn),
    closesAt: returnDeadline(booking.endsOn, settings),
  };
}

// Le locataire peut déclarer le véhicule non remis à partir de cette heure le jour du départ.
export const notProvidedFrom = (
  startsOn: Date,
  settings: Pick<InspectionSettings, 'notProvidedAfterHour'>,
) => new Date(departureOf(startsOn).getTime() + settings.notProvidedAfterHour * HOUR_MS);

// Délai de réponse du locataire à l'état des lieux de retour, puis acceptation tacite.
export const returnResponseDeadline = (
  submittedAt: Date,
  settings: Pick<InspectionSettings, 'returnResponseHours'>,
) => new Date(submittedAt.getTime() + settings.returnResponseHours * HOUR_MS);

// Sans état des lieux de retour envoyé à cette date, la location est close et la caution rendue.
export const returnDeadline = (
  endsOn: Date,
  settings: Pick<InspectionSettings, 'returnDeadlineHours'>,
) => new Date(rentalEndOf(endsOn).getTime() + settings.returnDeadlineHours * HOUR_MS);

// Un rappel est dû 24 h avant le délai.
export const reminderDue = (deadline: Date, now: Date) =>
  deadline.getTime() - DAY_MS <= now.getTime();

// Rappel 24 h avant un délai, ou tout de suite s'il reste moins de 24 h.
export const reminderBefore = (deadline: Date, now: Date) =>
  new Date(Math.max(deadline.getTime() - DAY_MS, now.getTime()));

// Kilomètres inclus sur la location ; null quand le kilométrage est illimité.
export const includedKm = (days: number, dailyLimitKm: number | null) =>
  dailyLimitKm === null ? null : days * dailyLimitKm;

// Caution rendue au locataire et retenue versée au bénéficiaire (sans commission).
export function depositSettlement(depositAmount: number, retentionAmount: number) {
  if (
    !Number.isInteger(retentionAmount) ||
    retentionAmount < 0 ||
    retentionAmount > depositAmount
  ) {
    throw new RangeError('La retenue doit être un entier entre 0 et la caution.');
  }
  return { refundAmount: depositAmount - retentionAmount, retentionAmount };
}

export const missingViews = (kinds: Iterable<string>): RequiredView[] => {
  const present = new Set(kinds);
  return INSPECTION_POLICY.requiredViews.filter((view) => !present.has(view));
};
