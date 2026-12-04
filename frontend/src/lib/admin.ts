import type { components } from './api/schema';

type Schemas = components['schemas'];

export type AdminDashboard = Schemas['AdminDashboard'];
export type DisputeSummary = Schemas['DisputeSummary'];
export type DisputePage = Schemas['DisputePage'];
export type DisputeDossier = Schemas['DisputeDossier'];
export type DecisionPreview = Schemas['DisputeDecisionPreview'];
export type AdminReview = Schemas['AdminReview'];
export type AdminReviewPage = Schemas['AdminReviewPage'];
export type AdminMoney = Schemas['AdminMoney'];
export type AdminTransfer = Schemas['AdminTransfer'];
export type ActionRequiredTransfer = AdminMoney['actionRequired'][number];
export type SetAsidePayment = AdminMoney['setAsidePayments'][number];

export type Invitation = Schemas['Invitation'];
export type CreatedInvitation = Schemas['CreatedInvitation'];
export type InvitationDetail = Schemas['InvitationDetail'];

export const ADMIN_HOME = '/compte/administration';
export const adminInvitationPath = (id: string) => `/compte/administration/invitations/${id}`;

// Codes d'invitation de la bêta (CU-BETA-01).
export const invitationStatusLabels: Record<Invitation['status'], string> = {
  ACTIVE: 'Actif',
  DISABLED: 'Désactivé',
  EXPIRED: 'Expiré',
  USED_UP: 'Épuisé',
};

// Lien d'inscription qui pré-remplit le code.
export const invitationLink = (origin: string, code: string) =>
  `${origin}/inscription?invitation=${encodeURIComponent(code)}`;

// Fin de validité : la date choisie, à 23 h 59 heure du Bénin (UTC+1, sans heure d'été).
export const invitationExpiry = (date: string) => `${date}T23:59:00+01:00`;
export const adminDisputePath = (id: string) => `/compte/administration/litiges/${id}`;

// Les valeurs de l'API arrivent en texte libre dans le dossier : une valeur inconnue reste affichée.
export const labelOf = (labels: Record<string, string>, value: string) => labels[value] ?? value;

export const transferReasonLabels: Record<string, string> = {
  CANCELLATION: 'Annulation',
  OVERPAYMENT: 'Paiement en trop',
  DEPOSIT_RETURN: 'Caution rendue',
  DEPARTURE: 'Versement au départ',
  LATE_CANCELLATION: 'Annulation tardive',
  DEPOSIT_RETENTION: 'Retenue sur la caution',
  DISPUTE_REFUND: 'Remboursement décidé',
  DISPUTE_PAYOUT: 'Versement décidé',
  SET_ASIDE_REFUND: 'Paiement mis de côté rendu',
};

export const transferStatusLabels: Record<string, string> = {
  WAITING: 'En attente',
  READY: 'À envoyer',
  SENT: 'Envoyé',
  SUCCEEDED: 'Réussi',
  ACTION_REQUIRED: 'À corriger',
};

export const waitingForLabels: Record<string, string> = {
  DISPUTE: 'retenu par le litige',
  PAYOUT_ACCOUNT: 'compte de versement à renseigner',
  RENTER_NETWORK: 'réseau du locataire à choisir',
  PLATFORM_BALANCE: 'solde du canal insuffisant',
  PROVIDER_SETUP: 'réglage de l’agrégateur',
};

export const paymentStatusLabels: Record<string, string> = {
  PENDING: 'En attente',
  SUCCEEDED: 'Reçu',
  FAILED: 'Échoué',
  SET_ASIDE: 'Mis de côté',
};

export const paymentMethodLabels: Record<string, string> = {
  MOBILE_MONEY: 'Mobile Money',
  CARD: 'Carte',
};

export const inspectionStatusLabels: Record<string, string> = {
  DRAFT: 'Brouillon',
  SUBMITTED: 'En attente de signature',
  SIGNED: 'Signé',
  CONTESTED: 'Retenue contestée',
};

// « 12 min », « 5 h », « 3 j » : ancienneté d'un élément en file.
export function age(iso: string, now = new Date()): string {
  const minutes = Math.max(Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000), 0);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} j`;
}

// 1 000 → « 10 % » ; 1 250 → « 12,5 % ».
export const percentOf = (bps: number) =>
  `${(bps / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`;

export type AdminUser = Schemas['AdminUser'];
export type AdminUserDetail = Schemas['AdminUserDetail'];
export type AdminVehicle = Schemas['AdminVehicle'];
export type AdminVehiclePage = Schemas['AdminVehiclePage'];
export type AdminCity = Schemas['AdminCity'];
export type AdminSetting = Schemas['AdminSettingList'][number];
export type AuditPage = Schemas['AuditPage'];
export type AuditEntry = AuditPage['data'][number];

export const adminAccountPath = (id: string) => `/compte/administration/comptes/${id}`;
export const auditPath = (filters: Record<string, string>) =>
  `/compte/administration/journal?${new URLSearchParams(filters).toString()}`;

export const accountStatusLabels: Record<AdminUser['status'], string> = {
  ACTIVE: 'Actif',
  SUSPENDED: 'Suspendu',
  DELETED: 'Supprimé',
};

export const reviewStatusLabels: Record<'PENDING' | 'APPROVED' | 'REJECTED', string> = {
  PENDING: 'À examiner',
  APPROVED: 'Vérifiée',
  REJECTED: 'Refusée',
};
