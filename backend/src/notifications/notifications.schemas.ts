import { z } from 'zod';

export const notificationListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20).meta({ example: 20 }),
  cursor: z.uuid().optional().meta({ description: 'Valeur `nextCursor` de la page précédente' }),
});

export const notificationSchema = z
  .object({
    id: z.uuid(),
    type: z
      .enum([
        'VERIFICATION_APPROVED',
        'VERIFICATION_REJECTED',
        'VEHICLE_DOCUMENT_EXPIRING',
        'VEHICLE_SUSPENDED',
        'BOOKING_REQUESTED',
        'BOOKING_ACCEPTED',
        'BOOKING_DECLINED',
        'BOOKING_EXPIRED',
        'BOOKING_CANCELLED',
        'MISSION_ASSIGNED',
        'MISSION_REMOVED',
        'AGENCY_DRIVER_LEFT',
        'BOOKING_PAID',
        'PAYMENT_REFUNDED',
        'REFUND_SENT',
        'REFUND_ACTION_REQUIRED',
        'PAYOUT_SENT',
        'PAYOUT_ACTION_REQUIRED',
        'PAYOUT_ACCOUNT_CHANGED',
        'INSPECTION_TO_SIGN',
        'INSPECTION_DIFFERENCE',
        'RENTAL_STARTED',
        'VEHICLE_NOT_PROVIDED',
        'RETURN_TO_REVIEW',
        'RETURN_RESPONSE_REMINDER',
        'RETURN_INSPECTION_REMINDER',
        'RETENTION_CONTESTED',
        'RENTAL_COMPLETED',
        'REVIEW_INVITATION',
        'REVIEW_REMINDER',
        'REVIEW_PUBLISHED',
        'BOOKING_RESPONSE_REMINDER',
        'PAYMENT_REMINDER',
        'DEPARTURE_REMINDER',
        'RETURN_REMINDER',
        'DISPUTE_OPENED',
        'DISPUTE_MESSAGE',
        'DISPUTE_WITHDRAWN',
        'DISPUTE_RESOLVED',
        'REVIEW_MODERATED',
        'REVIEW_REPORT_CLOSED',
        'VEHICLE_REINSTATED',
        'ACCOUNT_SUSPENDED',
        'ACCOUNT_REACTIVATED',
      ])
      .meta({
        description:
          'VERIFICATION_APPROVED : pièce, agence ou documents validés ; VERIFICATION_REJECTED : refusés ; VEHICLE_DOCUMENT_EXPIRING : assurance ou visite technique à renouveler (30 jours avant) ; VEHICLE_SUSPENDED : annonce suspendue à l’échéance ; BOOKING_REQUESTED : nouvelle demande de réservation à traiter ; BOOKING_ACCEPTED : demande acceptée, paiement attendu ; BOOKING_DECLINED : demande refusée ; BOOKING_EXPIRED : demande sans réponse ou réservation non payée dans le délai ; BOOKING_CANCELLED : réservation annulée par le locataire ou le loueur ; MISSION_ASSIGNED : nouvelle mission pour le chauffeur ; MISSION_REMOVED : mission retirée, annulée ou expirée ; AGENCY_DRIVER_LEFT : chauffeur parti, missions à réaffecter. Paiements (phase 6) : BOOKING_PAID, PAYMENT_REFUNDED, REFUND_SENT, REFUND_ACTION_REQUIRED, PAYOUT_SENT, PAYOUT_ACTION_REQUIRED, PAYOUT_ACCOUNT_CHANGED. États des lieux (phase 7) : INSPECTION_TO_SIGN, INSPECTION_DIFFERENCE, RENTAL_STARTED, VEHICLE_NOT_PROVIDED, RETURN_TO_REVIEW, RETURN_RESPONSE_REMINDER, RETURN_INSPECTION_REMINDER, RETENTION_CONTESTED, RENTAL_COMPLETED. Avis (phase 8) : REVIEW_INVITATION, REVIEW_REMINDER, REVIEW_PUBLISHED. Rappels (phase 8) : BOOKING_RESPONSE_REMINDER (6 h avant l’expiration d’une demande), PAYMENT_REMINDER (3 h avant la fin du délai de paiement), DEPARTURE_REMINDER (veille du départ), RETURN_REMINDER (dernier jour). Litiges (phase 9) : DISPUTE_OPENED, DISPUTE_MESSAGE, DISPUTE_WITHDRAWN, DISPUTE_RESOLVED. Administration (phase 9) : REVIEW_MODERATED (avis modéré), REVIEW_REPORT_CLOSED (signalement examiné), VEHICLE_REINSTATED (annonce rétablie), ACCOUNT_SUSPENDED, ACCOUNT_REACTIVATED',
      }),
    title: z.string().meta({ example: 'Pièce d’identité vérifiée' }),
    body: z.string(),
    link: z
      .string()
      .nullable()
      .meta({ description: 'Page du site concernée', example: '/compte/verification' }),
    readAt: z.iso.datetime().nullable().meta({ description: 'null tant qu’elle n’est pas lue' }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Notification' });

export const notificationPageSchema = z
  .object({
    data: z.array(notificationSchema),
    nextCursor: z.uuid().nullable().meta({ description: 'null sur la dernière page' }),
    unreadCount: z.int().meta({ description: 'Nombre total de notifications non lues' }),
  })
  .meta({ id: 'NotificationPage' });

export const notificationIdParamSchema = z.uuid('identifiant invalide');

export type NotificationListQuery = z.output<typeof notificationListQuerySchema>;
