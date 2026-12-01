import { z } from 'zod';
import { bookingStatusSchema } from './bookings.schemas.js';

export const MISSIONS_PAGE_SIZE = 20;

export const assignDriverSchema = z.object({
  driverId: z
    .uuid('identifiant invalide')
    .meta({ description: 'Chauffeur de l’agence à affecter' }),
});

export const driverCandidateListSchema = z
  .array(
    z.object({
      id: z.uuid(),
      firstName: z.string(),
      lastName: z.string(),
      driverLicenseVerified: z
        .boolean()
        .meta({
          description: 'false : ne peut pas être affecté tant que son permis n’est pas vérifié',
        }),
      available: z.boolean().meta({ description: 'Aucune autre mission sur ces dates' }),
      assigned: z.boolean().meta({ description: 'Déjà affecté à cette réservation' }),
    }),
  )
  .meta({ id: 'DriverCandidateList' });

export const missionQuerySchema = z.object({
  period: z.enum(['upcoming', 'past']).default('upcoming').meta({
    description: 'upcoming : missions en cours ou à venir ; past : missions terminées',
  }),
  page: z.coerce.number().int().min(1).max(100).default(1),
});

export const missionSchema = z
  .object({
    id: z.uuid(),
    reference: z.string().meta({ example: 'DH-7K3M9QX2' }),
    status: bookingStatusSchema,
    agency: z.object({ name: z.string() }),
    vehicle: z.object({
      make: z.string(),
      model: z.string(),
      year: z.int(),
      color: z.string(),
      registrationNumber: z.string().meta({ example: 'AB 1234 RB' }),
    }),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    days: z.int(),
    pickup: z.object({ city: z.string(), district: z.string() }),
    renter: z.object({
      firstName: z.string(),
      lastName: z
        .string()
        .meta({ description: 'Initiale seulement avant le paiement, nom complet ensuite' }),
      phone: z
        .string()
        .nullable()
        .meta({
          description: 'Seulement une fois la réservation payée',
          example: '+2290197000000',
        }),
    }),
  })
  .meta({
    id: 'Mission',
    description: 'Mission vue par le chauffeur : jamais de prix, de caution ni de commission',
  });

export const missionPageSchema = z
  .object({
    data: z.array(missionSchema),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  })
  .meta({ id: 'MissionPage' });

export type AssignDriver = z.output<typeof assignDriverSchema>;
export type MissionQuery = z.output<typeof missionQuerySchema>;
