import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

export const roleLabels: Record<Schemas['UserProfile']['roles'][number], string> = {
  RENTER: 'Locataire',
  OWNER: 'Propriétaire',
  ADMIN: 'Administrateur',
};

export const agencyRoleLabels: Record<Schemas['Agency']['myRoles'][number], string> = {
  OWNER: 'Titulaire',
  MANAGER: 'Gérant',
  DRIVER: 'Chauffeur',
};

export function formatAgencyRoles(roles: Schemas['Agency']['myRoles']): string {
  return roles.map((role) => agencyRoleLabels[role]).join(' et ');
}

export const agencyStatusLabels: Record<Schemas['Agency']['status'], string> = {
  PENDING_VERIFICATION: 'En attente de vérification',
  VERIFIED: 'Vérifiée',
  SUSPENDED: 'Suspendue',
};

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' });

export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

type ReviewItem = Schemas['VerificationReviewItem'];

export const verificationKindLabels: Record<ReviewItem['kind'], string> = {
  IDENTITY: 'Pièce d’identité',
  DRIVER_LICENSE: 'Permis de conduire',
  AGENCY: 'Agence',
  VEHICLE: 'Véhicule',
};

export const verificationStatusLabels: Record<ReviewItem['status'], string> = {
  PENDING: 'En attente',
  APPROVED: 'Validé',
  REJECTED: 'Refusé',
};

export const documentTypeLabels: Record<NonNullable<ReviewItem['documentType']>, string> = {
  NATIONAL_ID_CARD: 'Carte d’identité',
  CIP: 'CIP',
  PASSPORT: 'Passeport',
  BENIN_DRIVER_LICENSE: 'Permis béninois',
  INTERNATIONAL_DRIVER_LICENSE: 'Permis international',
};

export const documentRoleLabels: Record<ReviewItem['documents'][number]['role'], string> = {
  FRONT: 'Recto',
  BACK: 'Verso',
  SELFIE: 'Selfie',
  RCCM: 'RCCM',
  IFU: 'IFU',
  REGISTRATION_CERTIFICATE: 'Carte grise',
  INSURANCE: 'Assurance',
  TECHNICAL_INSPECTION: 'Visite technique',
  POWER_OF_ATTORNEY: 'Procuration',
};

export const rejectionReasonLabels: Record<NonNullable<ReviewItem['rejectionReason']>, string> = {
  UNREADABLE: 'Pièce illisible',
  EXPIRED: 'Pièce expirée',
  SELFIE_MISMATCH: 'Le selfie ne correspond pas',
  INCOMPLETE: 'Dossier incomplet',
  DOCUMENT_NOT_ACCEPTED: 'Pièce non acceptée',
  OTHER: 'Autre motif',
};

export const personVerificationLabels: Record<
  Schemas['PersonVerificationStatus']['status'],
  string
> = {
  NONE: 'Aucune pièce envoyée',
  PENDING: 'En cours de vérification',
  VERIFIED: 'Vérifiée',
  REJECTED: 'Refusée',
  EXPIRED: 'Expirée',
};

const dateTimeFormat = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}
