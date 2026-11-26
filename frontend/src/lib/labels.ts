import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

export const roleLabels: Record<Schemas['UserProfile']['roles'][number], string> = {
  RENTER: 'Locataire',
  OWNER: 'Propriétaire',
  ADMIN: 'Administrateur',
};

export const agencyRoleLabels: Record<Schemas['Agency']['myRole'], string> = {
  MANAGER: 'Gérant',
  STAFF: 'Gestionnaire',
};

export const agencyStatusLabels: Record<Schemas['Agency']['status'], string> = {
  PENDING_VERIFICATION: 'En attente de vérification',
  VERIFIED: 'Vérifiée',
  SUSPENDED: 'Suspendue',
};

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' });

export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}
