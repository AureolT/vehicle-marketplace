import type { components } from '@/lib/api/schema';
import { TIME_ZONE } from '@/lib/calendar';

type Schemas = components['schemas'];

export type Booking = Schemas['Booking'];
export type BookingStatus = Booking['status'];
export type BookingEligibility = Schemas['BookingEligibility'];
export type CancellationPreview = Schemas['BookingCancellationPreview'];
export type RenterCancelReason = NonNullable<Schemas['Booking']['cancellation']>['reason'];
export type ReceivedBooking = Schemas['ReceivedBooking'];
export type ReceivedBookingSummary = Schemas['ReceivedBookingSummary'];
export type DriverCandidate = Schemas['DriverCandidateList'][number];
export type Mission = Schemas['Mission'];
export type DeclineReason = Schemas['BookingDeclineReason'];

export const bookingStatusLabels: Record<BookingStatus, string> = {
  PENDING: 'En attente de réponse',
  DECLINED: 'Refusée',
  EXPIRED: 'Expirée',
  ACCEPTED: 'Acceptée, à payer',
  CONFIRMED: 'Confirmée',
  IN_PROGRESS: 'En cours',
  COMPLETED: 'Terminée',
  CANCELLED: 'Annulée',
};

export const bookingStatusTones: Record<
  BookingStatus,
  'neutral' | 'success' | 'accent' | 'danger'
> = {
  PENDING: 'accent',
  DECLINED: 'danger',
  EXPIRED: 'neutral',
  ACCEPTED: 'accent',
  CONFIRMED: 'success',
  IN_PROGRESS: 'success',
  COMPLETED: 'neutral',
  CANCELLED: 'neutral',
};

export const declineReasonLabels: Record<NonNullable<Booking['declineReason']>, string> = {
  VEHICLE_UNAVAILABLE: 'Véhicule indisponible',
  RENTER_PROFILE: 'Profil du locataire non adapté',
  OTHER: 'Autre motif',
};

export const cancelReasonLabels: Record<NonNullable<RenterCancelReason>, string> = {
  PLANS_CHANGED: 'Mes plans ont changé',
  FOUND_OTHER_VEHICLE: 'J’ai trouvé un autre véhicule',
  OWNER_PROBLEM: 'Problème avec le loueur',
  VEHICLE_UNAVAILABLE: 'Véhicule indisponible',
  BREAKDOWN_OR_ACCIDENT: 'Panne ou accident',
  VEHICLE_NOT_PROVIDED: 'Véhicule non remis',
  RENTER_NO_SHOW: 'Locataire absent au départ',
  OTHER: 'Autre raison',
};

export const RENTER_CANCEL_REASONS = [
  'PLANS_CHANGED',
  'FOUND_OTHER_VEHICLE',
  'OWNER_PROBLEM',
  'OTHER',
] as const;

// Motifs proposés au propriétaire ou à l'agence qui annule une réservation acceptée ou payée.
export const OWNER_CANCEL_REASONS = [
  'VEHICLE_UNAVAILABLE',
  'BREAKDOWN_OR_ACCIDENT',
  'OTHER',
] as const;

export const DECLINE_REASONS: DeclineReason[] = ['VEHICLE_UNAVAILABLE', 'RENTER_PROFILE', 'OTHER'];

// Les mêmes statuts, vus par celui qui loue son véhicule.
export const receivedStatusLabels: Record<BookingStatus, string> = {
  ...bookingStatusLabels,
  PENDING: 'À traiter',
  ACCEPTED: 'Paiement attendu',
  CONFIRMED: 'Payée',
};

type AgencyRoles = { myRoles: ('OWNER' | 'MANAGER' | 'DRIVER')[] }[];

// Reçoit des demandes : un propriétaire particulier, ou le titulaire et les gérants d'une agence.
export const receivesBookings = (roles: string[], agencies: AgencyRoles) =>
  roles.includes('OWNER') ||
  agencies.some((agency) => agency.myRoles.some((role) => role !== 'DRIVER'));

export const drivesForAnAgency = (agencies: AgencyRoles) =>
  agencies.some((agency) => agency.myRoles.includes('DRIVER'));

const deadlineFormat = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: TIME_ZONE,
});

export const formatDeadline = (iso: string) => deadlineFormat.format(new Date(iso));

// « dans 5 h 20 », « dans 12 min », ou null si l'échéance est passée.
export function timeLeft(iso: string, now = new Date()): string | null {
  const minutes = Math.floor((new Date(iso).getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return null;
  if (minutes < 60) return `dans ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 48) return `dans ${hours} h${rest ? ` ${String(rest).padStart(2, '0')}` : ''}`;
  return `dans ${Math.floor(hours / 24)} jours`;
}

// Adresse du récapitulatif de réservation : dates et option chauffeur dans l'adresse, pour les retrouver
// après une inscription ou une connexion.
export function reservationHref(
  vehicleId: string,
  { startsOn, endsOn, withDriver }: { startsOn: string; endsOn: string; withDriver: boolean },
): string {
  const query = new URLSearchParams({ debut: startsOn, fin: endsOn });
  if (withDriver) query.set('chauffeur', 'avec');
  return `/compte/reserver/${vehicleId}?${query.toString()}`;
}

const messageKey = (vehicleId: string) => `dohoun:reservation-message:${vehicleId}`;

export const draftMessage = {
  read: (vehicleId: string) =>
    typeof sessionStorage === 'undefined'
      ? ''
      : (sessionStorage.getItem(messageKey(vehicleId)) ?? ''),
  save: (vehicleId: string, message: string) => {
    if (typeof sessionStorage === 'undefined') return;
    if (message) sessionStorage.setItem(messageKey(vehicleId), message);
    else sessionStorage.removeItem(messageKey(vehicleId));
  },
};
