import { z } from 'zod';
import { bookingStatusSchema, cancellationSchema } from './bookings.schemas.js';

export const RECEIVED_BOOKINGS_PAGE_SIZE = 20;

export const declineReasonSchema = z.enum(['VEHICLE_UNAVAILABLE', 'RENTER_PROFILE', 'OTHER']).meta({
  id: 'BookingDeclineReason',
  description:
    'VEHICLE_UNAVAILABLE : véhicule indisponible ; RENTER_PROFILE : profil du locataire non adapté (le commentaire n’est pas montré au locataire) ; OTHER : autre motif',
});

export const receivedBookingQuerySchema = z.object({
  status: bookingStatusSchema.optional().meta({
    description:
      'Filtrer par statut. PENDING : triées par échéance de réponse, la plus proche d’abord',
  }),
  agencyId: z.uuid().optional().meta({ description: 'Seulement les véhicules de cette agence' }),
  page: z.coerce.number().int().min(1).max(100).default(1),
});

export const declineBookingSchema = z.object({
  reason: declineReasonSchema,
  comment: z
    .string()
    .trim()
    .max(300, '300 caractères au plus')
    .optional()
    .transform((value) => value || undefined)
    .meta({ example: 'Le véhicule part en révision ces jours-là.' }),
});

const summaryFields = {
  id: z.uuid(),
  reference: z.string().meta({ example: 'DH-7K3M9QX2' }),
  status: bookingStatusSchema,
  vehicle: z.object({ id: z.uuid(), make: z.string(), model: z.string(), year: z.int() }),
  agency: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
  days: z.int(),
  withDriver: z.boolean(),
  driver: z
    .object({ id: z.uuid(), firstName: z.string(), lastName: z.string() })
    .nullable()
    .meta({ description: 'Chauffeur affecté (location avec chauffeur d’une agence) ; null sinon' }),
  totalAmount: z.int().meta({ description: 'Prix de la location, figé à la demande' }),
  respondBy: z.iso.datetime(),
  payBy: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
};

export const receivedBookingSummarySchema = z
  .object({
    ...summaryFields,
    renter: z.object({ firstName: z.string(), lastName: z.string() }),
  })
  .meta({ id: 'ReceivedBookingSummary' });

export const receivedBookingPageSchema = z
  .object({
    data: z.array(receivedBookingSummarySchema),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  })
  .meta({ id: 'ReceivedBookingPage' });

export const receivedBookingSchema = z
  .object({
    ...summaryFields,
    renter: z.object({
      firstName: z.string(),
      lastName: z.string(),
      memberSince: z.iso.datetime(),
      phoneVerified: z.boolean(),
      phone: z
        .string()
        .nullable()
        .meta({ description: 'Numéro du locataire, une fois la réservation payée ; null avant' }),
      identityVerified: z.boolean(),
      driverLicenseVerified: z.boolean(),
      completedRentals: z.int(),
    }),
    message: z.string().nullable(),
    price: z.object({
      currency: z.string(),
      dailyPrice: z.int(),
      baseAmount: z.int(),
      discountPercent: z.int(),
      discountAmount: z.int(),
      driverDailyPrice: z.int().nullable(),
      driverAmount: z.int(),
      totalAmount: z.int(),
      depositAmount: z.int().meta({ description: 'Caution, conservée par la plateforme' }),
      commissionRateBps: z.int().meta({ description: 'Taux de commission (1000 = 10 %)' }),
      commissionAmount: z.int(),
      payoutAmount: z.int().meta({
        description: 'Versé au départ de la location : prix de la location moins la commission',
      }),
    }),
    respondedAt: z.iso.datetime().nullable(),
    declineReason: declineReasonSchema.nullable(),
    declineComment: z.string().nullable(),
    cancellation: cancellationSchema
      .extend({
        retainedCommissionAmount: z.int(),
        payoutAmount: z.int().meta({
          description:
            'Part retenue versée au bénéficiaire, commission déduite (annulation tardive)',
        }),
      })
      .nullable()
      .meta({ description: 'null si non annulée' }),
    available: z.boolean().nullable().meta({
      description:
        'Pour une demande en attente : true si les dates sont toujours libres ; null sinon',
    }),
  })
  .meta({
    id: 'ReceivedBooking',
    description:
      'Demande vue par le propriétaire ou l’agence. Le téléphone du locataire n’est montré qu’après le paiement.',
  });

export type ReceivedBookingQuery = z.output<typeof receivedBookingQuerySchema>;
export type DeclineBooking = z.output<typeof declineBookingSchema>;
