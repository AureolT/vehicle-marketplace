import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

export type Review = Schemas['Review'];
export type ReviewSide = Schemas['ReviewSide'];
export type BookingReviews = Schemas['BookingReviews'];
export type NewReview = Schemas['NewReview'];
export type RatingSummary = Schemas['RatingSummary'];
export type ReviewPage = Schemas['ReviewPage'];
export type AccountReview = Schemas['AccountReview'];
export type ReviewReportReason = Schemas['ReviewReportReason'];

export type ReviewAudience = 'renter' | 'manager';

export type CriterionKey = 'vehicleRating' | 'punctualityRating' | 'communicationRating';

// Critères notés, selon le côté de l'auteur (AVIS.md).
export const criteriaLabels: Record<ReviewSide, Record<CriterionKey, string>> = {
  RENTER: {
    vehicleRating: 'État du véhicule',
    punctualityRating: 'Ponctualité de la remise',
    communicationRating: 'Communication',
  },
  OWNER: {
    vehicleRating: 'Soin du véhicule',
    punctualityRating: 'Ponctualité (remise et retour)',
    communicationRating: 'Communication',
  },
};

export const CRITERIA: CriterionKey[] = [
  'vehicleRating',
  'punctualityRating',
  'communicationRating',
];

export const COMMENT_MAX = 1000;

export const reviewPath = (audience: ReviewAudience, bookingId: string) =>
  audience === 'renter'
    ? `/compte/reservations/${bookingId}/avis`
    : `/compte/demandes/${bookingId}/avis`;

export const bookingPath = (audience: ReviewAudience, bookingId: string) =>
  audience === 'renter' ? `/compte/reservations/${bookingId}` : `/compte/demandes/${bookingId}`;

const monthFormat = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

// « 2026-12 » → « décembre 2026 ».
export const periodLabel = (period: string) =>
  monthFormat.format(new Date(`${period}-01T00:00:00Z`));

export const formatAverage = (value: number) => value.toFixed(1).replace('.', ',');

export const reportReasonLabels: Record<ReviewReportReason, string> = {
  ABUSIVE: 'Propos injurieux',
  PERSONAL_DATA: 'Données personnelles',
  OFF_TOPIC: 'Hors sujet (ne parle pas de la location)',
  FAKE: 'Faux avis',
};

export const REPORT_COMMENT_MAX = 500;

export type PublisherKind = 'OWNER' | 'AGENCY';

// Profil public du loueur d'une annonce.
export const profileHref = (publisher: { kind: PublisherKind; profileId: string }) =>
  publisher.kind === 'AGENCY'
    ? `/agences/${publisher.profileId}`
    : `/proprietaires/${publisher.profileId}`;

export type ReviewSource =
  | { kind: 'listing'; id: string }
  | { kind: 'owner'; id: string }
  | { kind: 'agency'; id: string }
  | { kind: 'renter'; id: string };
