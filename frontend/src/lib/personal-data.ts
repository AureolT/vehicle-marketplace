import type { components } from './api/schema';

type Schemas = components['schemas'];

export type PersonalDataStatus = Schemas['PersonalDataStatus'];
export type DataExport = Schemas['DataExport'];

export const PERSONAL_DATA_PATH = '/compte/profil/donnees';

// Taille lisible d'une archive.
export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

// Ce que la suppression efface et ce qu'elle garde (DONNEES_PERSONNELLES.md, « Effacement »).
export const ERASED = [
  'Nom, e-mail, téléphone et mot de passe',
  'Pièces d’identité, selfie, permis et documents de vos véhicules',
  'Photos de vos véhicules, notifications, sessions et comptes Google liés',
];

export const KEPT = [
  'Réservations, paiements et virements, 10 ans, rattachés à un compte anonyme',
  'Contrats signés, tels quels, pour la même durée',
  'Avis et messages de litige, signés « Ancien membre »',
];
