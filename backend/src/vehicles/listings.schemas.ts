import { z } from 'zod';
import { citySchema } from '../cities/cities.schemas.js';
import { ratingSummarySchema } from '../reviews/reviews.schemas.js';
import { driverOptionSchema, vehicleCategorySchema } from './vehicles.schemas.js';

export const LISTING_SEARCH_POLICY = {
  pageSize: 20,
  maxPage: 50,
  maxRentalDays: 90,
} as const;

const isoDay = (description: string) =>
  z.iso.date('date au format AAAA-MM-JJ attendue').meta({ description, example: '2026-12-24' });

const categories = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .pipe(z.array(vehicleCategorySchema).min(1).max(7))
  .meta({
    description: 'Une ou plusieurs catégories, séparées par des virgules',
    example: 'SUV,FOUR_BY_FOUR',
  });

export const listingSearchQuerySchema = z.object({
  city: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'ville invalide')
    .meta({ description: 'Identifiant lisible de la ville (`GET /cities`)', example: 'cotonou' }),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .default('BJ')
    .meta({ example: 'BJ' }),
  startsOn: isoDay('Premier jour de location ; avec `endsOn`').optional(),
  endsOn: isoDay('Dernier jour de location (compris) ; avec `startsOn`').optional(),
  category: categories.optional(),
  transmission: z.enum(['MANUAL', 'AUTOMATIC']).optional(),
  minSeats: z.coerce.number().int().min(1).max(60).optional().meta({ example: 5 }),
  driver: z.enum(['with', 'without']).optional().meta({
    description: 'with : avec chauffeur ; without : sans chauffeur ; absent : indifférent',
  }),
  maxDailyPrice: z.coerce
    .number()
    .int()
    .min(1000)
    .max(5_000_000)
    .optional()
    .meta({ description: 'Budget maximal par jour, en FCFA', example: 40000 }),
  sort: z.enum(['price_asc', 'price_desc', 'recent']).default('price_asc').meta({
    description: 'price_asc : moins cher d’abord ; price_desc ; recent : dernières publiées',
  }),
  page: z.coerce.number().int().min(1).max(LISTING_SEARCH_POLICY.maxPage).default(1),
});

const quoteSchema = z
  .object({
    days: z.int(),
    rentalAmount: z.int(),
    discountPercent: z.int(),
    discountAmount: z.int(),
    driverAmount: z.int(),
    totalAmount: z
      .int()
      .meta({ description: 'Prix total des dates, en FCFA, caution non comprise' }),
    depositAmount: z.int(),
    withDriver: z.boolean(),
  })
  .meta({ id: 'ListingQuote' });

export const publisherSchema = z
  .object({
    kind: z.enum(['OWNER', 'AGENCY']),
    displayName: z.string().meta({
      description: 'Prénom et initiale du propriétaire, ou nom de l’agence',
      example: 'Koffi Z.',
    }),
    badge: z.enum(['Identité vérifiée', 'Agence vérifiée']),
  })
  .meta({ id: 'ListingPublisher' });

const publicPublisherSchema = publisherSchema
  .extend({
    profileId: z.uuid().meta({
      description:
        'Profil public du loueur : `GET /profiles/owners/{id}` (OWNER) ou `GET /profiles/agencies/{id}` (AGENCY)',
    }),
  })
  .meta({ id: 'PublicPublisher' });

export const photoSchema = z.object({
  url: z.string(),
  thumbnailUrl: z.string(),
  view: z.enum(['FRONT', 'BACK', 'SIDE', 'INTERIOR', 'OTHER']),
});

export const listingSummarySchema = z
  .object({
    id: z.uuid(),
    make: z.string(),
    model: z.string(),
    year: z.int(),
    category: vehicleCategorySchema,
    transmission: z.enum(['MANUAL', 'AUTOMATIC']),
    fuel: z.enum(['PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC']),
    seats: z.int(),
    airConditioning: z.boolean(),
    city: citySchema,
    district: z.string(),
    currency: z.string(),
    dailyPrice: z.int(),
    driverOption: driverOptionSchema,
    driverDailyPrice: z.int().nullable(),
    coverPhoto: photoSchema.nullable(),
    publisher: publicPublisherSchema,
    rating: ratingSummarySchema.meta({
      description: 'Avis des locataires sur ce véhicule ; moyennes à partir de 3 avis',
    }),
    quote: quoteSchema
      .nullable()
      .meta({ description: 'Prix des dates recherchées ; null sans dates' }),
    publishedAt: z.iso.datetime(),
  })
  .meta({ id: 'ListingSummary' });

export const listingPageSchema = z
  .object({
    data: z.array(listingSummarySchema),
    page: z.int(),
    pageSize: z.int(),
    total: z.int().meta({ description: 'Nombre total d’annonces correspondantes' }),
  })
  .meta({ id: 'ListingPage' });

export const listingDetailSchema = listingSummarySchema
  .extend({
    color: z.string(),
    description: z.string().nullable(),
    weeklyDiscountPercent: z.int().nullable(),
    monthlyDiscountPercent: z.int().nullable(),
    depositAmount: z.int(),
    dailyMileageLimitKm: z.int().nullable(),
    minRentalDays: z.int(),
    maxRentalDays: z.int(),
    noticeDays: z.int(),
    photos: z.array(photoSchema),
    available: z.boolean().nullable().meta({
      description:
        'Avec des dates : true si le véhicule est libre sur toute la période (aucune indisponibilité ni réservation acceptée) ; null sans dates',
    }),
  })
  .meta({
    id: 'ListingDetail',
    description:
      'Fiche publique : jamais d’immatriculation ni de coordonnées ; le loueur par son profil public',
  });

export const listingQuoteQuerySchema = z.object({
  startsOn: isoDay('Premier jour de location').optional(),
  endsOn: isoDay('Dernier jour de location (compris)').optional(),
  withDriver: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional()
    .meta({ description: 'Avec chauffeur (si l’annonce le propose au choix)' }),
});

export type ListingSearchQuery = z.output<typeof listingSearchQuerySchema>;
export type ListingQuoteQuery = z.output<typeof listingQuoteQuerySchema>;
