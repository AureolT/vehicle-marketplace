import { z } from 'zod';

const iso = z.string().meta({ format: 'date-time' });
const vehicleStatus = z.enum(['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'SUSPENDED', 'ARCHIVED']);

export const adminVehicleQuerySchema = z.object({
  search: z.string().trim().min(2, '2 caractères minimum').max(64).optional().meta({
    description: 'Marque, modèle, plaque, nom du propriétaire ou de l’agence',
  }),
  status: vehicleStatus
    .optional()
    .meta({ description: 'Sans filtre : toutes sauf les brouillons' }),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

export const suspensionSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, '3 caractères minimum')
      .max(500, '500 caractères maximum')
      .meta({
        description: 'Motif, montré au loueur et conservé dans le journal d’audit',
        example: 'Photos qui ne correspondent pas au véhicule',
      }),
  })
  .meta({ id: 'SuspensionRequest' });

export const adminVehicleSchema = z
  .object({
    id: z.uuid(),
    status: vehicleStatus,
    make: z.string(),
    model: z.string(),
    year: z.int(),
    registrationNumber: z.string(),
    city: z.string(),
    dailyPrice: z.int(),
    publisher: z.object({
      kind: z.enum(['OWNER', 'AGENCY']),
      id: z.uuid(),
      name: z.string(),
    }),
    publishedAt: iso.nullable(),
    suspendedAt: iso.nullable(),
    suspensionReason: z.string().nullable(),
    suspendedByOperator: z
      .boolean()
      .meta({ description: 'Suspendue par l’équipe (et non par un document expiré)' }),
    bookings: z.int(),
    updatedAt: iso,
  })
  .meta({ id: 'AdminVehicle' });

export const adminVehiclePageSchema = z
  .object({
    data: z.array(adminVehicleSchema),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  })
  .meta({ id: 'AdminVehiclePage' });

export type AdminVehicleQuery = z.output<typeof adminVehicleQuerySchema>;
export type SuspensionInput = z.output<typeof suspensionSchema>;
