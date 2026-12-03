import { z } from 'zod';
import { reviewReportReasonSchema, reviewSideSchema } from '../reviews/reviews.schemas.js';

const iso = z.string().meta({ format: 'date-time' });

export const adminReviewQuerySchema = z.object({
  state: z.enum(['reported', 'hidden']).default('reported').meta({
    description:
      'reported : signalements à traiter, le plus ancien en tête ; hidden : avis masqués',
  }),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

export const moderateReviewSchema = z
  .object({
    action: z.enum(['KEEP', 'MASK_PASSAGE', 'HIDE']).meta({
      description:
        'KEEP : l’avis reste tel quel ; MASK_PASSAGE : le passage est remplacé par « [passage retiré par la modération] » ; HIDE : l’avis est masqué et sort des moyennes',
    }),
    passage: z.string().trim().min(1).max(1000).optional().meta({
      description: 'Passage exact à retirer du commentaire (MASK_PASSAGE)',
    }),
  })
  .refine((input) => input.action !== 'MASK_PASSAGE' || Boolean(input.passage), {
    message: 'Choisissez le passage à retirer',
    path: ['passage'],
  })
  .meta({ id: 'ModerateReviewRequest' });

export const restoreReviewSchema = z
  .object({
    reason: z.string().trim().min(3).max(500).meta({
      description: 'Pourquoi l’avis est rétabli, conservé dans le journal d’audit',
    }),
  })
  .meta({ id: 'RestoreReviewRequest' });

export const adminReviewSchema = z
  .object({
    id: z.uuid(),
    side: reviewSideSchema,
    author: z.string().meta({ description: 'Nom complet de l’auteur' }),
    subject: z.string().meta({ description: 'Qui est noté' }),
    rating: z.int(),
    vehicleRating: z.int(),
    punctualityRating: z.int(),
    communicationRating: z.int(),
    comment: z.string().nullable().meta({ description: 'Commentaire d’origine' }),
    moderatedComment: z
      .string()
      .nullable()
      .meta({ description: 'Commentaire montré, s’il a été modéré' }),
    publishedAt: iso.nullable(),
    hiddenAt: iso.nullable(),
    booking: z.object({
      id: z.uuid(),
      reference: z.string(),
      vehicle: z.string(),
      startsOn: z.string(),
      endsOn: z.string(),
      disputes: z.array(z.object({ id: z.uuid(), reference: z.string(), status: z.string() })),
    }),
    reports: z.array(
      z.object({
        id: z.uuid(),
        reason: reviewReportReasonSchema,
        reasonLabel: z.string(),
        comment: z.string().nullable(),
        reporter: z.string(),
        createdAt: iso,
        resolvedAt: iso.nullable(),
      }),
    ),
    openReports: z.int(),
  })
  .meta({ id: 'AdminReview' });

export const adminReviewPageSchema = z
  .object({
    data: z.array(adminReviewSchema),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  })
  .meta({ id: 'AdminReviewPage' });

export type AdminReviewQuery = z.output<typeof adminReviewQuerySchema>;
export type ModerateReviewInput = z.output<typeof moderateReviewSchema>;
export type RestoreReviewInput = z.output<typeof restoreReviewSchema>;
