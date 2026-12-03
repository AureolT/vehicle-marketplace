import { z } from 'zod';
import { ratingSummarySchema } from '../reviews/reviews.schemas.js';
import { listingSummarySchema } from '../vehicles/listings.schemas.js';

export const publicProfileSchema = z
  .object({
    kind: z.enum(['OWNER', 'AGENCY']),
    id: z.uuid(),
    displayName: z.string().meta({
      description: 'Prénom et initiale du propriétaire, ou nom de l’agence',
      example: 'Koffi A.',
    }),
    badges: z
      .array(z.enum(['Identité vérifiée', 'Téléphone vérifié', 'Agence vérifiée']))
      .meta({ description: 'Vérifications faites par la plateforme' }),
    memberSince: z.iso.datetime().meta({ description: 'Création du compte ou de l’agence' }),
    city: z.string().nullable().meta({
      description: 'Ville de l’agence, ou de la dernière annonce du propriétaire',
    }),
    completedRentals: z.int().meta({ description: 'Locations terminées' }),
    rating: ratingSummarySchema.meta({
      description: 'Avis des locataires sur tous ses véhicules ; moyennes à partir de 3 avis',
    }),
    listings: z.array(listingSummarySchema).meta({
      description: 'Annonces publiées, les plus récentes d’abord (20 au plus)',
    }),
  })
  .meta({
    id: 'PublicProfile',
    description: 'Profil public d’un loueur : jamais de nom complet, téléphone, e-mail ni plaque',
  });
