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
