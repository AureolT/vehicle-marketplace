import { z } from 'zod';
import { userProfileSchema } from '../auth/auth.schemas.js';

export const adminUserListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20).meta({ example: 20 }),
  cursor: z.uuid().optional().meta({ description: 'Valeur `nextCursor` de la page précédente' }),
  search: z.string().trim().min(2, '2 caractères minimum').max(64).optional().meta({
    description: 'Recherche dans le numéro, l’e-mail, le prénom ou le nom',
    example: 'Houngbo',
  }),
});

export const userIdParamSchema = z.uuid('identifiant invalide');

export const adminUserSchema = userProfileSchema
  .extend({
    status: z.enum(['ACTIVE', 'SUSPENDED', 'DELETED']).meta({
      description: 'DELETED : suppression demandée, données effacées après 30 jours',
    }),
    suspendedAt: z.iso.datetime().nullable(),
    suspensionReason: z.string().nullable().meta({ description: 'Motif communiqué au compte' }),
    deletionRequestedAt: z.iso.datetime().nullable(),
    erasedAt: z.iso.datetime().nullable().meta({
      description: 'Données personnelles effacées : la suppression ne peut plus être annulée',
    }),
  })
  .meta({ id: 'AdminUser', description: "Compte vu par l'administration" });

const verificationState = z.enum(['PENDING', 'APPROVED', 'REJECTED']).nullable();
const bookingCounts = z.object({
  active: z.int().meta({ description: 'En attente, acceptées, confirmées ou en cours' }),
  completed: z.int(),
  total: z.int(),
});

export const adminUserDetailSchema = adminUserSchema
  .extend({
    verification: z.object({ identity: verificationState, driverLicense: verificationState }),
    agencies: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        status: z.enum(['PENDING_VERIFICATION', 'VERIFIED', 'SUSPENDED']),
        role: z.enum(['OWNER', 'MANAGER', 'DRIVER']),
      }),
    ),
    bookings: z.object({ asRenter: bookingCounts, asOwner: bookingCounts }),
    ownerCancellations90Days: z
      .int()
      .meta({ description: 'Réservations annulées par ce propriétaire sur 90 jours' }),
    vehicles: z
      .record(z.string(), z.int())
      .meta({ description: 'Annonces du propriétaire particulier, par statut' }),
    disputes: z.array(
      z.object({
        id: z.uuid(),
        reference: z.string(),
        bookingReference: z.string(),
        reason: z.string(),
        status: z.string(),
        openedBy: z.enum(['RENTER', 'OWNER']),
        createdAt: z.iso.datetime(),
      }),
    ),
    reports: z.object({
      onTheirReviews: z.int().meta({ description: 'Signalements reçus par ses avis' }),
      made: z.int().meta({ description: 'Signalements qu’il a faits' }),
    }),
  })
  .meta({ id: 'AdminUserDetail', description: 'Fiche d’un compte' });

export const adminUserPageSchema = z
  .object({
    data: z.array(adminUserSchema),
    nextCursor: z.uuid().nullable().meta({ description: 'null sur la dernière page' }),
  })
  .meta({ id: 'AdminUserPage' });

export const updateUserStatusSchema = z
  .object({
    status: z.enum(['ACTIVE', 'SUSPENDED']),
    reason: z
      .string()
      .trim()
      .min(3, '3 caractères minimum')
      .max(500, '500 caractères maximum')
      .meta({
        description: 'Motif, conservé dans le journal d’audit',
        example: 'Fraude au paiement signalée',
      }),
  })
  .meta({ id: 'UpdateUserStatusRequest' });

export type AdminUserListQuery = z.output<typeof adminUserListQuerySchema>;
export type UpdateUserStatusInput = z.output<typeof updateUserStatusSchema>;
