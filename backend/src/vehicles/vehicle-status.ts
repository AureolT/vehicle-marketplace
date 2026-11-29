import type { VehicleStatus } from '../generated/prisma/client.js';

// Cycle de vie d'une annonce : seule la vérification par l'administration publie ; une annonce publiée
// revient en brouillon si un élément vérifié change (de nouveaux documents sont alors nécessaires), et une
// annonce archivée ne revient jamais.
const TRANSITIONS: Record<VehicleStatus, VehicleStatus[]> = {
  DRAFT: ['IN_REVIEW', 'ARCHIVED'],
  IN_REVIEW: ['PUBLISHED', 'DRAFT', 'ARCHIVED'],
  PUBLISHED: ['DRAFT', 'SUSPENDED', 'ARCHIVED'],
  SUSPENDED: ['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED'],
  ARCHIVED: [],
};

export function canTransition(from: VehicleStatus, to: VehicleStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

// Champs vérifiés par l'administration sur les documents : les modifier sur une annonce publiée ou
// suspendue impose de renvoyer des documents à jour.
export const REVIEWED_FIELDS = ['registrationNumber'] as const;

export function needsNewDocuments(
  status: VehicleStatus,
  changedFields: readonly string[],
): boolean {
  return (
    (status === 'PUBLISHED' || status === 'SUSPENDED') &&
    changedFields.some((field) => (REVIEWED_FIELDS as readonly string[]).includes(field))
  );
}

export function normalizeRegistration(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, ' ');
}
