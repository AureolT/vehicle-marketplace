import { z } from 'zod';
import { CONTACT_DETAILS_MESSAGE, containsContactDetails, REVIEW_POLICY } from './review-rules.js';

const rating = (description: string) => z.int().min(1).max(5).meta({ description });

export const reviewSideSchema = z.enum(['RENTER', 'OWNER']).meta({
  id: 'ReviewSide',
  description: 'Côté de l’auteur : le locataire, ou le loueur (propriétaire ou agence)',
});

export const newReviewSchema = z
  .object({
    rating: rating('Note générale, de 1 à 5'),
    vehicleRating: rating(
      'Locataire : état du véhicule ; loueur : soin du véhicule par le locataire',
    ),
    punctualityRating: rating(
      'Locataire : ponctualité de la remise ; loueur : ponctualité à la remise et au retour',
    ),
    communicationRating: rating('Communication'),
    comment: z
      .string()
      .trim()
      .max(REVIEW_POLICY.commentMaxLength)
      .refine((text) => !containsContactDetails(text), CONTACT_DETAILS_MESSAGE)
      .nullable()
      .optional()
      .meta({ description: 'Facultatif ; sans numéro de téléphone, adresse e-mail ni lien' }),
  })
  .strict()
  .meta({ id: 'NewReview' });
export type NewReview = z.infer<typeof newReviewSchema>;

export const reviewSchema = z
  .object({
    id: z.uuid(),
    side: reviewSideSchema,
    author: z.string().meta({ description: 'Prénom et initiale, ou nom de l’agence' }),
    period: z.string().meta({ description: 'Mois de la location (AAAA-MM)', example: '2026-12' }),
    rating: z.int(),
    vehicleRating: z.int(),
    punctualityRating: z.int(),
    communicationRating: z.int(),
    comment: z.string().nullable(),
    publishedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    reportedByMe: z
      .boolean()
      .meta({ description: 'Le compte connecté a signalé cet avis ; false sans session' }),
  })
  .meta({ id: 'Review' });
export type ReviewView = z.infer<typeof reviewSchema>;

export const bookingReviewsSchema = z
  .object({
    side: reviewSideSchema.meta({ description: 'Côté du compte qui consulte' }),
    subject: z.string().meta({ description: 'Qui le compte note : le loueur ou le locataire' }),
    bookingStatus: z.string(),
    writable: z.boolean().meta({ description: 'Le compte peut écrire son avis maintenant' }),
    writeBy: z.iso
      .datetime()
      .nullable()
      .meta({ description: 'Fin du délai pour écrire, une fois la location terminée' }),
    mine: reviewSchema.nullable().meta({ description: 'Avis de ce côté, publié ou non' }),
    theirs: reviewSchema
      .nullable()
      .meta({ description: 'Avis de l’autre partie, seulement une fois publié' }),
  })
  .meta({ id: 'BookingReviews' });
export type BookingReviews = z.infer<typeof bookingReviewsSchema>;

const averageField = (description: string) =>
  z
    .number()
    .nullable()
    .meta({ description: `${description}, au dixième ; null sous 3 avis` });

export const ratingSummarySchema = z
  .object({
    count: z.int().meta({ description: 'Avis publiés et non masqués' }),
    average: averageField('Moyenne des notes générales'),
    vehicleAverage: averageField('Moyenne des notes sur le véhicule'),
    punctualityAverage: averageField('Moyenne des notes de ponctualité'),
    communicationAverage: averageField('Moyenne des notes de communication'),
  })
  .meta({ id: 'RatingSummary' });

const page = z.coerce.number().int().min(1).max(500).default(1);

export const reviewPageQuerySchema = z.object({ page });
export type ReviewPageQuery = z.output<typeof reviewPageQuerySchema>;

export const reviewPageSchema = z
  .object({
    rating: ratingSummarySchema,
    data: z.array(reviewSchema),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  })
  .meta({ id: 'ReviewPage', description: 'Avis publiés, du plus récent au plus ancien' });
export type ReviewPage = z.infer<typeof reviewPageSchema>;

export const myReviewsQuerySchema = z.object({
  direction: z.enum(['received', 'written']).default('received').meta({
    description: 'received : avis publiés reçus ; written : avis écrits, publiés ou non',
  }),
  page,
});
export type MyReviewsQuery = z.output<typeof myReviewsQuerySchema>;

export const myReviewSchema = reviewSchema
  .extend({
    bookingId: z.uuid(),
    vehicle: z.string().meta({ example: 'Toyota RAV4' }),
    subject: z.string().meta({ description: 'Qui est noté : le loueur ou le locataire' }),
    hidden: z.boolean().meta({
      description:
        'Masqué par la modération : seul son auteur le voit encore, dans ses avis écrits',
    }),
  })
  .meta({ id: 'AccountReview' });

export const myReviewPageSchema = z
  .object({
    data: z.array(myReviewSchema),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  })
  .meta({ id: 'AccountReviewPage' });

export const reviewReportReasonSchema = z
  .enum(['ABUSIVE', 'PERSONAL_DATA', 'OFF_TOPIC', 'FAKE'])
  .meta({
    id: 'ReviewReportReason',
    description:
      'ABUSIVE : propos injurieux ; PERSONAL_DATA : données personnelles ; OFF_TOPIC : hors sujet ; FAKE : faux avis',
  });

export const newReviewReportSchema = z
  .object({
    reason: reviewReportReasonSchema,
    comment: z
      .string()
      .trim()
      .max(REVIEW_POLICY.reportCommentMaxLength)
      .nullable()
      .optional()
      .meta({ description: 'Précision facultative pour l’opératrice' }),
  })
  .strict()
  .meta({ id: 'NewReviewReport' });
export type NewReviewReport = z.infer<typeof newReviewReportSchema>;

export const reviewReportSchema = z
  .object({
    id: z.uuid(),
    reviewId: z.uuid(),
    reason: reviewReportReasonSchema,
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'ReviewReport' });
