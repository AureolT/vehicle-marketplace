import { z } from 'zod';

export const BETA_LIMITS = { maxUses: 1000, maxValidityDays: 365 } as const;

export const betaStatusSchema = z
  .object({
    inviteOnly: z.boolean().meta({
      description: 'Bêta fermée : un code d’invitation est demandé pour créer un compte',
    }),
    contactEmail: z.email().nullable().meta({
      description: 'Adresse pour demander une invitation ou signaler un problème',
      example: 'beta@dohoun.bj',
    }),
  })
  .meta({ id: 'BetaStatus' });

export const invitationCodeInputSchema = z.string().trim().min(1).max(32).meta({
  description:
    'Code d’invitation reçu (`DHN-XXXX-XXXX`), en majuscules ou minuscules, avec ou sans tirets',
  example: 'DHN-7K4Q-2MXA',
});

export const invitationStatusSchema = z.enum(['ACTIVE', 'DISABLED', 'EXPIRED', 'USED_UP']).meta({
  description:
    'ACTIVE : utilisable ; DISABLED : désactivé par l’administration ; EXPIRED : date dépassée ; USED_UP : toutes les utilisations consommées',
});

export const invitationSchema = z
  .object({
    id: z.uuid(),
    label: z.string().meta({ description: 'Pour qui ou pour quoi', example: 'Agence Akwaba' }),
    hint: z.string().meta({
      description: 'Quatre derniers caractères, pour reconnaître le code',
      example: '2MXA',
    }),
    maxUses: z.int(),
    usedCount: z.int(),
    expiresAt: z.iso.datetime(),
    disabledAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    status: invitationStatusSchema,
  })
  .meta({
    id: 'Invitation',
    description: 'Code d’invitation de la bêta (le code n’est pas gardé)',
  });

export const invitationListSchema = z.array(invitationSchema).meta({ id: 'InvitationList' });

export const createdInvitationSchema = invitationSchema
  .extend({
    code: z.string().meta({
      description: 'Le code à transmettre. Affiché une seule fois : il n’est pas conservé',
      example: 'DHN-7K4Q-2MXA',
    }),
  })
  .meta({ id: 'CreatedInvitation' });

export const invitationDetailSchema = invitationSchema
  .extend({
    accounts: z.array(
      z.object({
        id: z.uuid(),
        firstName: z.string(),
        lastName: z.string(),
        email: z.string().nullable(),
        createdAt: z.iso.datetime(),
      }),
    ),
  })
  .meta({ id: 'InvitationDetail' });

export const createInvitationSchema = z
  .object({
    label: z.string().trim().min(1, 'obligatoire').max(80, '80 caractères maximum').meta({
      description: 'Pour qui ou pour quoi (visible des opératrices seulement)',
      example: 'Agence Akwaba',
    }),
    maxUses: z
      .int()
      .min(1)
      .max(BETA_LIMITS.maxUses)
      .meta({ description: 'Nombre de comptes que le code peut créer', example: 5 }),
    expiresAt: z.iso
      .datetime({ offset: true })
      .transform((value) => new Date(value))
      .refine((date) => date.getTime() > Date.now(), 'la date doit être dans le futur')
      .refine(
        (date) => date.getTime() <= Date.now() + BETA_LIMITS.maxValidityDays * 24 * 3600 * 1000,
        `${BETA_LIMITS.maxValidityDays} jours au plus`,
      )
      .meta({ description: 'Fin de validité', example: '2027-03-01T23:59:00+01:00' }),
  })
  .meta({ id: 'CreateInvitationRequest' });

export const invitationIdParamSchema = z.uuid('identifiant invalide');

export type CreateInvitationInput = z.output<typeof createInvitationSchema>;
