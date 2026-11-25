import { z } from 'zod';
import { userProfileSchema } from '../auth/auth.schemas.js';

export const adminUserListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20).meta({ example: 20 }),
  cursor: z.uuid().optional().meta({ description: 'Valeur `nextCursor` de la page précédente' }),
  search: z
    .string()
    .trim()
    .min(2, '2 caractères minimum')
    .max(64)
    .optional()
    .meta({ description: 'Recherche dans le numéro, le prénom ou le nom', example: 'Houngbo' }),
});

export const userIdParamSchema = z.uuid('identifiant invalide');

export const adminUserSchema = userProfileSchema
  .extend({ status: z.enum(['ACTIVE', 'SUSPENDED']) })
  .meta({ id: 'AdminUser', description: "Compte vu par l'administration" });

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
