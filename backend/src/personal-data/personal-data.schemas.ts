import { z } from 'zod';
import { codeSchema } from '../auth/auth.schemas.js';

export const dataExportSchema = z
  .object({
    id: z.uuid(),
    status: z.enum(['PENDING', 'READY', 'FAILED', 'EXPIRED']).meta({
      description:
        'PENDING : en préparation ; READY : téléchargeable jusqu’à expiresAt ; FAILED : à redemander ; EXPIRED : effacée',
    }),
    createdAt: z.iso.datetime(),
    readyAt: z.iso.datetime().nullable(),
    expiresAt: z.iso.datetime().nullable(),
    size: z.int().nullable().meta({ description: 'Taille de l’archive en octets' }),
  })
  .meta({ id: 'DataExport', description: 'Copie des données du compte (archive ZIP)' });

export const deletionBlockerSchema = z
  .object({
    code: z.enum(['BOOKINGS', 'MISSIONS', 'DISPUTES', 'TRANSFERS', 'DEBT', 'AGENCY_MEMBERS']),
    message: z.string(),
  })
  .meta({ id: 'DeletionBlocker' });

export const personalDataStatusSchema = z
  .object({
    latestExport: dataExportSchema.nullable(),
    deletion: z.object({
      allowed: z.boolean(),
      blockers: z.array(deletionBlockerSchema),
      confirmation: z.enum(['PASSWORD', 'EMAIL_CODE']).meta({
        description: 'Mot de passe, ou code par e-mail pour un compte Google sans mot de passe',
      }),
      erasureDays: z.int().meta({ description: 'Délai avant l’effacement, en jours' }),
    }),
  })
  .meta({ id: 'PersonalDataStatus', description: '« Mes données » : copie et suppression' });

export const dataExportLinkSchema = z
  .object({
    url: z.string().meta({ description: 'Lien signé vers l’archive ZIP' }),
    expiresAt: z.iso.datetime().meta({ description: 'Fin de validité du lien (10 minutes)' }),
  })
  .meta({ id: 'DataExportLink' });

export const accountDeletionSchema = z
  .object({
    password: z.string().min(1).max(128).optional().meta({
      description: 'Mot de passe du compte, s’il en a un',
      example: 'MonVoyage2026!',
    }),
    code: codeSchema.optional().meta({ description: 'Code reçu par e-mail (compte Google)' }),
  })
  .meta({ id: 'AccountDeletionRequest' });

export const accountDeletionResultSchema = z
  .object({
    erasureAfter: z.iso.datetime().meta({
      description: 'Date à partir de laquelle les données personnelles sont effacées',
    }),
  })
  .meta({ id: 'AccountDeletionResult' });

export const operatorDeletionSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, '3 caractères minimum')
      .max(500, '500 caractères maximum')
      .meta({
        description: 'Comment la demande a été reçue et l’identité vérifiée (journal d’audit)',
        example: 'Demande par e-mail du 4 décembre, identité vérifiée par appel',
      }),
  })
  .meta({ id: 'OperatorDeletionRequest' });

export const exportIdParamSchema = z.uuid('identifiant invalide');

export type AccountDeletionInput = z.output<typeof accountDeletionSchema>;
export type OperatorDeletionInput = z.output<typeof operatorDeletionSchema>;
