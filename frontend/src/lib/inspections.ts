import type { components } from '@/lib/api/schema';
import type { ContractAudience } from '@/lib/contracts';

type Schemas = components['schemas'];

export type InspectionState = Schemas['InspectionState'];
export type Inspection = Schemas['Inspection'];
export type InspectionPhoto = Schemas['InspectionFile'];
export type InspectionFileKind = Schemas['InspectionFileKind'];
export type FuelLevel = Schemas['FuelLevel'];
export type Cleanliness = Schemas['Cleanliness'];
export type Equipment = Schemas['InspectionEquipment'];
export type InspectionSlug = 'departure' | 'return';

export const REQUIRED_VIEWS = [
  'FRONT',
  'BACK',
  'LEFT',
  'RIGHT',
  'DASHBOARD',
  'INTERIOR_FRONT',
  'INTERIOR_BACK',
  'TRUNK',
] as const satisfies InspectionFileKind[];

export const MAX_EXTRA_PHOTOS = 12;

export const fileKindLabels: Record<InspectionFileKind, string> = {
  FRONT: 'Avant',
  BACK: 'Arrière',
  LEFT: 'Côté gauche',
  RIGHT: 'Côté droit',
  DASHBOARD: 'Tableau de bord',
  INTERIOR_FRONT: 'Intérieur avant',
  INTERIOR_BACK: 'Intérieur arrière',
  TRUNK: 'Coffre',
  EXTRA: 'Photo en plus',
  DAMAGE: 'Dégât',
  RETENTION_PROOF: 'Justificatif',
};

export const viewHints: Partial<Record<InspectionFileKind, string>> = {
  DASHBOARD: 'Compteur et jauge de carburant lisibles',
};

export const fuelLevelLabels: Record<FuelLevel, string> = {
  EMPTY: 'Vide',
  QUARTER: '1/4',
  HALF: '1/2',
  THREE_QUARTERS: '3/4',
  FULL: 'Plein',
};

export const cleanlinessLabels: Record<Cleanliness, string> = {
  CLEAN: 'Propre',
  NEEDS_CLEANING: 'À nettoyer',
  DIRTY: 'Sale',
};

export const equipmentLabels: Record<Equipment, string> = {
  SPARE_WHEEL: 'Roue de secours',
  JACK: 'Cric',
  WARNING_TRIANGLE: 'Triangle',
  SAFETY_VEST: 'Gilet',
  VEHICLE_PAPERS: 'Papiers du véhicule',
};

export const answerMethodLabels: Record<NonNullable<Inspection['answerMethod']>, string> = {
  APP: 'dans l’application',
  SMS_CODE: 'avec un code SMS',
  TACIT: 'tacitement, sans réponse dans le délai',
};

export const kindTitles: Record<InspectionSlug, string> = {
  departure: 'État des lieux de départ',
  return: 'État des lieux de retour',
};

const slugPath: Record<InspectionSlug, string> = { departure: 'depart', return: 'retour' };

export const inspectionPageOf = (
  bookingId: string,
  audience: ContractAudience,
  kind: InspectionSlug,
) =>
  `${
    {
      renter: `/compte/reservations/${bookingId}`,
      manager: `/compte/demandes/${bookingId}`,
      driver: `/compte/missions/${bookingId}`,
    }[audience]
  }/etat-des-lieux/${slugPath[kind]}`;

export const formatKm = (km: number) => `${new Intl.NumberFormat('fr-FR').format(km)} km`;

export type RetentionReason = Schemas['RetentionReason'];

export const retentionReasonLabels: Record<RetentionReason, string> = {
  DAMAGE: 'Dégât',
  FUEL: 'Carburant',
  MILEAGE: 'Kilomètres en plus',
  CLEANING: 'Nettoyage',
  LATE_RETURN: 'Retour en retard',
  OTHER: 'Autre',
};

const FUEL_ORDER: FuelLevel[] = ['EMPTY', 'QUARTER', 'HALF', 'THREE_QUARTERS', 'FULL'];

// Écart entre le départ et le retour, pour un relevé : texte court et s'il est en faveur du locataire.
export function fuelChange(before: FuelLevel | null, after: FuelLevel | null) {
  if (!before || !after) return null;
  const diff = FUEL_ORDER.indexOf(after) - FUEL_ORDER.indexOf(before);
  return diff === 0
    ? { text: 'Identique', ok: true }
    : { text: diff > 0 ? 'Plus qu’au départ' : 'Moins qu’au départ', ok: diff > 0 };
}

export function mileageNote(drivenKm: number | null, includedKm: number | null) {
  if (drivenKm === null) return null;
  if (includedKm === null) return { text: `${formatKm(drivenKm)} parcourus, illimité`, ok: true };
  const over = drivenKm - includedKm;
  return {
    text: `${formatKm(drivenKm)} sur ${formatKm(includedKm)} inclus${over > 0 ? ` : ${formatKm(over)} de plus` : ''}`,
    ok: over <= 0,
  };
}
