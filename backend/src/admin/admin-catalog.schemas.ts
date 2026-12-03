import { z } from 'zod';

const iso = z.string().meta({ format: 'date-time' });
const country = z
  .string()
  .regex(/^[A-Z]{2}$/, 'code pays sur deux lettres majuscules attendu')
  .default('BJ')
  .meta({ description: 'Pays (ISO 3166-1 alpha-2), Bénin par défaut', example: 'BJ' });
const cityName = z
  .string()
  .trim()
  .min(2, '2 caractères minimum')
  .max(80, '80 caractères maximum')
  .regex(/[A-Za-zÀ-ÿ]/, 'un nom de ville est attendu')
  .meta({ example: 'Lokossa' });

const queue = z.object({ count: z.int(), oldestAt: iso.nullable() });

export const adminDashboardSchema = z
  .object({
    queues: z.object({
      people: queue.meta({ description: 'Identités et permis à vérifier' }),
      agencies: queue,
      vehicles: queue.meta({ description: 'Véhicules à contrôler' }),
      disputes: queue.extend({
        nextDecisionBy: iso.nullable().meta({ description: 'Prochaine décision due' }),
        overdue: z.int().meta({ description: 'Litiges dont la décision visée est dépassée' }),
      }),
      reviews: queue.meta({ description: 'Avis signalés, ancienneté du plus ancien signalement' }),
      transfers: queue.extend({
        waitingBalance: z.int().meta({ description: 'Virements en attente de solde' }),
        waitingSince: iso.nullable(),
      }),
      setAsidePayments: queue.meta({ description: 'Paiements mis de côté pas encore remboursés' }),
    }),
    month: z.object({
      from: iso.meta({ description: 'Début du mois, heure du Bénin' }),
      confirmedBookings: z.int(),
      paidAmount: z.int().meta({ description: 'Paiements reçus, en FCFA' }),
      commissionAmount: z.int().meta({ description: 'Commission de Dohoun, moins celle rendue' }),
      publishedListings: z.int(),
      publishedByAgencies: z.int(),
    }),
  })
  .meta({ id: 'AdminDashboard' });

export const adminCityQuerySchema = z.object({ country });

export const adminCitySchema = z
  .object({
    id: z.uuid(),
    countryCode: z.string(),
    name: z.string(),
    slug: z.string(),
    active: z.boolean().meta({ description: 'Proposée dans les choix' }),
    position: z.int(),
    publishedVehicles: z.int(),
  })
  .meta({ id: 'AdminCity' });

export const adminCityListSchema = z.array(adminCitySchema).meta({ id: 'AdminCityList' });

export const newCitySchema = z
  .object({ countryCode: country, name: cityName, active: z.boolean().default(true) })
  .meta({ id: 'NewCityRequest' });

export const updateCitySchema = z
  .object({ name: cityName.optional(), active: z.boolean().optional() })
  .refine((input) => input.name !== undefined || input.active !== undefined, {
    message: 'Rien à modifier',
  })
  .meta({ id: 'UpdateCityRequest' });

export const cityOrderSchema = z
  .object({
    countryCode: country,
    ids: z
      .array(z.uuid())
      .min(1)
      .max(500)
      .meta({ description: 'Toutes les villes du pays, dans l’ordre' }),
  })
  .meta({ id: 'CityOrderRequest' });

export const adminSettingListSchema = z
  .array(
    z.object({
      key: z.string(),
      group: z.string(),
      label: z.string(),
      value: z.string(),
      unit: z.string().nullable(),
    }),
  )
  .meta({ id: 'AdminSettingList', description: 'Réglages en lecture seule' });

export const auditQuerySchema = z.object({
  action: z.string().trim().min(2).max(64).optional().meta({
    description: 'Type d’action, ou son début (ex. `dispute.` ou `admin.user.suspended`)',
  }),
  actorId: z.uuid().optional(),
  targetId: z.string().trim().min(1).max(64).optional(),
  reference: z.string().trim().min(3).max(20).optional().meta({
    description:
      'Référence lisible : réservation (DH-…) avec ses paiements et virements, ou litige (LIT-…)',
  }),
  from: z.iso.date().optional().meta({ description: 'Depuis ce jour inclus (AAAA-MM-JJ, UTC)' }),
  to: z.iso.date().optional().meta({ description: 'Jusqu’à ce jour exclu (AAAA-MM-JJ, UTC)' }),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

export const auditPageSchema = z
  .object({
    data: z.array(
      z.object({
        id: z.uuid(),
        action: z.string(),
        actorId: z.uuid().nullable(),
        actor: z.string().nullable().meta({ description: 'Nom du compte, null pour le système' }),
        targetType: z.string().nullable(),
        targetId: z.string().nullable(),
        ipAddress: z.string().nullable(),
        metadata: z.unknown().nullable(),
        createdAt: iso,
      }),
    ),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  })
  .meta({ id: 'AuditPage' });

export type NewCityInput = z.output<typeof newCitySchema>;
export type UpdateCityInput = z.output<typeof updateCitySchema>;
export type CityOrderInput = z.output<typeof cityOrderSchema>;
export type AuditQuery = z.output<typeof auditQuerySchema>;
export type AdminCityQuery = z.output<typeof adminCityQuerySchema>;
