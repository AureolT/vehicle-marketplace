import type { components } from './api/schema';

type Schemas = components['schemas'];

export type Payment = Schemas['Payment'];
export type PaymentOptions = Schemas['PaymentOptions'];
export type Refund = Schemas['Refund'];
export type MobileNetwork = Schemas['MobileNetwork'];
export type Payout = Schemas['Payout'];
export type PayoutList = Schemas['PayoutList'];
export type PayoutAccount = Schemas['PayoutAccount'];
export type PayoutAccountState = Schemas['PayoutAccountState'];

export const NETWORKS: MobileNetwork[] = ['MTN', 'MOOV', 'CELTIIS'];

export const networkLabels: Record<MobileNetwork, string> = {
  MTN: 'MTN Mobile Money',
  MOOV: 'Moov Money',
  CELTIIS: 'Celtiis Cash',
};

export const refundStatusLabels: Record<Refund['status'], string> = {
  WAITING: 'Réseau à choisir',
  READY: 'À envoyer',
  SENT: 'Envoyé',
  SUCCEEDED: 'Remboursé',
  ACTION_REQUIRED: 'À corriger',
};

export const refundReasonLabels: Record<Refund['reason'], string> = {
  CANCELLATION: 'Annulation',
  OVERPAYMENT: 'Paiement en trop',
  DEPOSIT_RETURN: 'Caution',
};

export const payoutStatusLabels: Record<Payout['status'], string> = {
  WAITING: 'En attente du compte',
  READY: 'À venir',
  SENT: 'Envoyé',
  SUCCEEDED: 'Versé',
  ACTION_REQUIRED: 'À corriger',
};

export const payoutReasonLabels: Record<Payout['reason'], string> = {
  DEPARTURE: 'Départ de la location',
  LATE_CANCELLATION: 'Annulation tardive',
  DEPOSIT_RETENTION: 'Retenue sur la caution',
};

// Le locataire doit choisir le réseau de son numéro vérifié pour que le remboursement parte.
export const refundNeedsNetwork = (refund: Refund) =>
  refund.status === 'WAITING' || refund.status === 'ACTION_REQUIRED';

// « 3,5 à 3,9 % »
export function cardFeeRange({ min, max }: { min: number; max: number }): string {
  const percent = (bps: number) =>
    (bps / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  return min === max ? `${percent(min)} %` : `${percent(min)} à ${percent(max)} %`;
}

// Les versements sont visibles par le propriétaire particulier et par le titulaire d'une agence, jamais
// par les gérants ni les chauffeurs.
export const heldAgencies = <T extends { myRoles: string[] }>(agencies: T[]) =>
  agencies.filter((agency) => agency.myRoles.includes('OWNER'));

export const receivesPayouts = (roles: string[], agencies: { myRoles: string[] }[]) =>
  roles.includes('OWNER') || heldAgencies(agencies).length > 0;
