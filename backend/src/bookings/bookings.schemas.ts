import { z } from 'zod';
import { photoSchema, publisherSchema } from '../vehicles/listings.schemas.js';
import { BOOKING_POLICY } from './booking-rules.js';

const isoDay = (description: string) =>
  z.iso.date('date au format AAAA-MM-JJ attendue').meta({ description, example: '2026-12-12' });

export const bookingStatusSchema = z
  .enum([
    'PENDING',
    'DECLINED',
    'EXPIRED',
    'ACCEPTED',
    'CONFIRMED',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
  ])
  .meta({
    id: 'BookingStatus',
    description:
      'PENDING : en attente de réponse ; DECLINED : refusée ; EXPIRED : sans réponse ou sans paiement dans le délai ; ACCEPTED : acceptée, en attente de paiement ; CONFIRMED : payée ; IN_PROGRESS : location en cours ; COMPLETED : terminée ; CANCELLED : annulée',
  });

export const createBookingSchema = z.object({
  vehicleId: z.uuid('identifiant invalide').meta({ description: 'Annonce à réserver' }),
  startsOn: isoDay('Premier jour de location'),
  endsOn: isoDay('Dernier jour de location (compris)'),
  withDriver: z.boolean().default(false).meta({ description: 'Location avec chauffeur' }),
  message: z
    .string()
    .trim()
    .max(BOOKING_POLICY.messageMaxLength, `${BOOKING_POLICY.messageMaxLength} caractères au plus`)
    .optional()
    .transform((value) => value || undefined)
    .meta({
      description: 'Message au propriétaire, texte brut',
      example: 'Bonjour, je viens pour un mariage à Ouidah le 13.',
    }),
  expectedTotalAmount: z.int().min(0).meta({
    description:
      'Prix de la location affiché au locataire, en FCFA. Sert seulement à vérifier que le prix n’a pas changé (409 `BOOKING_PRICE_CHANGED` sinon) : le prix enregistré est toujours calculé par le serveur.',
    example: 157500,
  }),
});

export const bookingEligibilityQuerySchema = z.object({
  withDriver: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .default(false)
    .meta({ description: 'Location avec chauffeur : le permis n’est alors pas exigé' }),
});

const requirementStatus = z.enum(['NONE', 'PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED']);

export const bookingEligibilitySchema = z
  .object({
    eligible: z.boolean().meta({ description: 'true si une demande peut être envoyée' }),
    phoneVerified: z.boolean(),
    identity: requirementStatus.meta({ description: 'Vérification de la pièce d’identité' }),
    driverLicense: requirementStatus
      .nullable()
      .meta({ description: 'Vérification du permis ; null pour une location avec chauffeur' }),
    missing: z.array(z.enum(['PHONE', 'IDENTITY', 'DRIVER_LICENSE'])).meta({
      description: 'Conditions à remplir avant d’envoyer une demande',
    }),
  })
  .meta({ id: 'BookingEligibility' });

export const bookingListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20).meta({ example: 20 }),
  cursor: z.uuid().optional().meta({ description: 'Valeur `nextCursor` de la page précédente' }),
});

export const cancellationSchema = z
  .object({
    cancelledAt: z.iso.datetime(),
    cancelledBy: z.enum(['RENTER', 'OWNER']),
    reason: z
      .enum([
        'PLANS_CHANGED',
        'FOUND_OTHER_VEHICLE',
        'OWNER_PROBLEM',
        'VEHICLE_UNAVAILABLE',
        'BREAKDOWN_OR_ACCIDENT',
        'VEHICLE_NOT_PROVIDED',
        'RENTER_NO_SHOW',
        'OTHER',
      ])
      .nullable(),
    renterRefundAmount: z.int().meta({ description: 'Remboursé au locataire, caution comprise' }),
    retainedAmount: z.int().meta({ description: 'Retenu sur le prix (annulation tardive)' }),
  })
  .meta({ id: 'BookingCancellation' });

const priceSchema = z
  .object({
    currency: z.string().meta({ example: 'XOF' }),
    dailyPrice: z.int(),
    baseAmount: z.int().meta({ description: 'Durée × prix par jour' }),
    discountPercent: z.int(),
    discountAmount: z.int(),
    driverDailyPrice: z.int().nullable(),
    driverAmount: z.int(),
    totalAmount: z.int().meta({ description: 'Prix de la location, figé à la demande' }),
    depositAmount: z.int().meta({ description: 'Caution, en plus du prix' }),
  })
  .meta({ id: 'BookingPrice' });

export const bookingSchema = z
  .object({
    id: z.uuid(),
    reference: z.string().meta({ example: 'DH-7K3M9QX2' }),
    status: bookingStatusSchema,
    vehicle: z.object({
      id: z.uuid(),
      make: z.string(),
      model: z.string(),
      year: z.int(),
      city: z.string().meta({ example: 'Cotonou' }),
      district: z.string(),
      registrationNumber: z
        .string()
        .nullable()
        .meta({ description: 'Immatriculation, une fois la réservation payée ; null avant' }),
      coverPhoto: photoSchema.nullable(),
    }),
    publisher: publisherSchema,
    contactPhone: z.string().nullable().meta({
      description:
        'Téléphone du propriétaire ou de l’agence, une fois la réservation payée ; null avant',
    }),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    days: z.int(),
    withDriver: z.boolean(),
    message: z.string().nullable(),
    price: priceSchema,
    respondBy: z.iso.datetime().meta({ description: 'Date limite de réponse du propriétaire' }),
    payBy: z.iso
      .datetime()
      .nullable()
      .meta({ description: 'Date limite de paiement, après l’accord' }),
    paidAt: z.iso
      .datetime()
      .nullable()
      .meta({ description: 'Date du paiement qui a confirmé la réservation' }),
    declineReason: z.enum(['VEHICLE_UNAVAILABLE', 'RENTER_PROFILE', 'OTHER']).nullable(),
    declineComment: z.string().nullable().meta({
      description: 'Commentaire du propriétaire ; jamais montré pour RENTER_PROFILE',
    }),
    cancellation: cancellationSchema.nullable().meta({ description: 'null si non annulée' }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Booking', description: 'Réservation vue par le locataire' });

export const renterCancelReasonSchema = z
  .enum(['PLANS_CHANGED', 'FOUND_OTHER_VEHICLE', 'OWNER_PROBLEM', 'OTHER'])
  .meta({
    description:
      'PLANS_CHANGED : changement de programme ; FOUND_OTHER_VEHICLE : autre véhicule trouvé ; OWNER_PROBLEM : problème avec le loueur ; OTHER : autre raison',
  });

const cancelComment = z
  .string()
  .trim()
  .max(300, '300 caractères au plus')
  .optional()
  .transform((value) => value || undefined)
  .meta({ description: 'Commentaire interne, non montré à l’autre partie' });

export const renterCancelSchema = z.object({
  reason: renterCancelReasonSchema.optional(),
  comment: cancelComment,
});

export const ownerCancelSchema = z.object({
  reason: z.enum(['VEHICLE_UNAVAILABLE', 'BREAKDOWN_OR_ACCIDENT', 'OTHER']).meta({
    description:
      'Obligatoire. VEHICLE_UNAVAILABLE : véhicule indisponible ; BREAKDOWN_OR_ACCIDENT : panne ou accident ; OTHER : autre motif',
  }),
  comment: cancelComment,
});

export const cancellationPreviewSchema = z
  .object({
    cancellable: z.boolean(),
    problem: z
      .string()
      .nullable()
      .meta({ description: 'Pourquoi l’annulation est impossible ; null si elle est possible' }),
    paid: z
      .boolean()
      .meta({ description: 'false tant que la réservation n’est pas payée : rien à rembourser' }),
    late: z.boolean().meta({ description: 'Moins de 48 h avant le départ : 50 % du prix retenus' }),
    freeUntil: z.iso.datetime().meta({ description: 'Annulation sans frais jusqu’à cette date' }),
    renterRefundAmount: z.int().meta({ description: 'Remboursé au locataire, caution comprise' }),
    retainedAmount: z.int().meta({ description: 'Retenu sur le prix de la location' }),
    retainedCommissionAmount: z.int(),
  })
  .meta({ id: 'BookingCancellationPreview' });

export const bookingPageSchema = z
  .object({
    data: z.array(bookingSchema),
    nextCursor: z.uuid().nullable().meta({ description: 'null sur la dernière page' }),
  })
  .meta({ id: 'BookingPage' });

export type CreateBooking = z.output<typeof createBookingSchema>;
export type BookingEligibilityQuery = z.output<typeof bookingEligibilityQuerySchema>;
export type BookingListQuery = z.output<typeof bookingListQuerySchema>;
export type RenterCancel = z.output<typeof renterCancelSchema>;
export type OwnerCancel = z.output<typeof ownerCancelSchema>;
