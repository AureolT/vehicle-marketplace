import type { EmailFamily, NotificationType } from '../generated/prisma/client.js';

// Familles d'e-mails (CU-NOT-01) : « rappels » et « avis » se coupent ; les autres engagent de l'argent,
// la sécurité ou une décision sur une réservation et partent toujours. La notification dans
// l'application est enregistrée dans tous les cas.
export type EmailFamilyKey = 'ACCOUNT' | 'BOOKINGS' | 'PAYMENTS' | 'INSPECTIONS' | EmailFamily;

export interface EmailFamilyInfo {
  family: EmailFamilyKey;
  label: string;
  description: string;
  optional: boolean;
}

export const EMAIL_FAMILIES: EmailFamilyInfo[] = [
  {
    family: 'ACCOUNT',
    label: 'Compte et sécurité',
    description: 'Vérifications, documents et annonces',
    optional: false,
  },
  {
    family: 'BOOKINGS',
    label: 'Réservations',
    description: 'Demandes, réponses, annulations et missions',
    optional: false,
  },
  {
    family: 'PAYMENTS',
    label: 'Paiements',
    description: 'Paiements, remboursements et versements',
    optional: false,
  },
  {
    family: 'INSPECTIONS',
    label: 'États des lieux',
    description: 'Départ, retour, caution et fin de location',
    optional: false,
  },
  {
    family: 'REMINDERS',
    label: 'Rappels',
    description: 'Réponse, paiement, départ, retour et avis à écrire',
    optional: true,
  },
  {
    family: 'REVIEWS',
    label: 'Avis',
    description: 'Invitations à noter une location et avis publiés',
    optional: true,
  },
];

export const familyInfo = (family: EmailFamilyKey) =>
  EMAIL_FAMILIES.find((info) => info.family === family)!;

export const isOptionalFamily = (family: EmailFamilyKey): family is EmailFamily =>
  familyInfo(family).optional;

const FAMILY_OF: Record<NotificationType, EmailFamilyKey> = {
  VERIFICATION_APPROVED: 'ACCOUNT',
  VERIFICATION_REJECTED: 'ACCOUNT',
  VEHICLE_DOCUMENT_EXPIRING: 'ACCOUNT',
  VEHICLE_SUSPENDED: 'ACCOUNT',
  BOOKING_REQUESTED: 'BOOKINGS',
  BOOKING_ACCEPTED: 'BOOKINGS',
  BOOKING_DECLINED: 'BOOKINGS',
  BOOKING_EXPIRED: 'BOOKINGS',
  BOOKING_CANCELLED: 'BOOKINGS',
  MISSION_ASSIGNED: 'BOOKINGS',
  MISSION_REMOVED: 'BOOKINGS',
  AGENCY_DRIVER_LEFT: 'BOOKINGS',
  BOOKING_PAID: 'PAYMENTS',
  PAYMENT_REFUNDED: 'PAYMENTS',
  REFUND_SENT: 'PAYMENTS',
  REFUND_ACTION_REQUIRED: 'PAYMENTS',
  PAYOUT_SENT: 'PAYMENTS',
  PAYOUT_ACTION_REQUIRED: 'PAYMENTS',
  PAYOUT_ACCOUNT_CHANGED: 'PAYMENTS',
  INSPECTION_TO_SIGN: 'INSPECTIONS',
  INSPECTION_DIFFERENCE: 'INSPECTIONS',
  RENTAL_STARTED: 'INSPECTIONS',
  VEHICLE_NOT_PROVIDED: 'INSPECTIONS',
  RETURN_TO_REVIEW: 'INSPECTIONS',
  // Ces deux rappels précèdent une acceptation tacite ou une retenue sur la caution : toujours envoyés.
  RETURN_RESPONSE_REMINDER: 'INSPECTIONS',
  RETURN_INSPECTION_REMINDER: 'INSPECTIONS',
  RETENTION_CONTESTED: 'INSPECTIONS',
  RENTAL_COMPLETED: 'INSPECTIONS',
  BOOKING_RESPONSE_REMINDER: 'REMINDERS',
  PAYMENT_REMINDER: 'REMINDERS',
  DEPARTURE_REMINDER: 'REMINDERS',
  RETURN_REMINDER: 'REMINDERS',
  REVIEW_REMINDER: 'REMINDERS',
  REVIEW_INVITATION: 'REVIEWS',
  REVIEW_PUBLISHED: 'REVIEWS',
  // Un litige engage de l'argent et une décision sur la réservation : toujours envoyé.
  DISPUTE_OPENED: 'BOOKINGS',
  DISPUTE_MESSAGE: 'BOOKINGS',
  DISPUTE_WITHDRAWN: 'BOOKINGS',
  DISPUTE_RESOLVED: 'BOOKINGS',
  REVIEW_MODERATED: 'REVIEWS',
  REVIEW_REPORT_CLOSED: 'REVIEWS',
  VEHICLE_REINSTATED: 'ACCOUNT',
  ACCOUNT_SUSPENDED: 'ACCOUNT',
  ACCOUNT_REACTIVATED: 'ACCOUNT',
  DATA_EXPORT_READY: 'ACCOUNT',
  ACCOUNT_DELETION_REQUESTED: 'ACCOUNT',
  ACCOUNT_DELETION_CANCELLED: 'ACCOUNT',
};

export const familyOf = (type: NotificationType) => FAMILY_OF[type];
