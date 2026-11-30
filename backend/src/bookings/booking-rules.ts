import { randomInt } from 'node:crypto';
import { CALENDAR_POLICY } from '../vehicles/rental-calendar.js';

export const BOOKING_POLICY = {
  responseHours: 24,
  paymentHours: 12,
  maxPendingPerRenter: 5,
  messageMaxLength: 500,
  freeCancellationHours: 48,
} as const;

const HOUR_MS = 3600 * 1000;
const REFERENCE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function zoneOffsetMs(at: Date, timeZone: string): number {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return (match[1] === '-' ? -minutes : minutes) * 60 * 1000;
}

// Départ = début du premier jour de location, à minuit heure locale. Les dates de location sont stockées
// à minuit UTC (colonnes « date ») : au Bénin (UTC+1), le départ du 12 décembre est le 11 à 23 h UTC.
export function departureOf(startsOn: Date, timeZone: string = CALENDAR_POLICY.timeZone): Date {
  return new Date(startsOn.getTime() - zoneOffsetMs(startsOn, timeZone));
}

// Le délai de réponse ne dépasse jamais le départ.
export function responseDeadline(now: Date, departure: Date): Date {
  const deadline = new Date(now.getTime() + BOOKING_POLICY.responseHours * HOUR_MS);
  return deadline < departure ? deadline : departure;
}

export function paymentDeadline(now: Date, departure: Date): Date {
  const deadline = new Date(now.getTime() + BOOKING_POLICY.paymentHours * HOUR_MS);
  return deadline < departure ? deadline : departure;
}

// Commission en francs CFA entiers, arrondie à l'unité inférieure (taux en points de base : 1000 = 10 %).
export const commissionOf = (amount: number, rateBps: number) =>
  Math.floor((amount * rateBps) / 10_000);

export interface CancellationAmounts {
  late: boolean;
  renterRefundAmount: number;
  retainedAmount: number;
  retainedCommissionAmount: number;
}

// Politique d'annulation (PAIEMENTS.md). Rien n'est payé avant la confirmation. Une fois payée : tout est
// rendu si le propriétaire annule ou si le locataire annule au moins 48 h avant le départ ; sinon 50 % du
// prix de la location sont retenus (arrondis en faveur du locataire), la caution est toujours rendue, et
// le bénéficiaire reçoit la part retenue moins la commission habituelle.
export function cancellationAmounts(
  booking: {
    status: 'PENDING' | 'ACCEPTED' | 'CONFIRMED';
    totalAmount: number;
    depositAmount: number;
    commissionRateBps: number;
  },
  by: 'RENTER' | 'OWNER',
  departure: Date,
  now: Date,
): CancellationAmounts {
  const late =
    by === 'RENTER' &&
    departure.getTime() - now.getTime() < BOOKING_POLICY.freeCancellationHours * HOUR_MS;
  if (booking.status !== 'CONFIRMED') {
    return { late, renterRefundAmount: 0, retainedAmount: 0, retainedCommissionAmount: 0 };
  }
  const retainedAmount = late ? Math.floor(booking.totalAmount / 2) : 0;
  return {
    late,
    renterRefundAmount: booking.totalAmount + booking.depositAmount - retainedAmount,
    retainedAmount,
    retainedCommissionAmount: commissionOf(retainedAmount, booking.commissionRateBps),
  };
}

export function newBookingReference(): string {
  let code = '';
  for (let i = 0; i < 8; i++) code += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  return `DH-${code}`;
}
