import { z } from 'zod';
import { codeSchema, emailSchema } from '../auth/auth.schemas.js';
import { mobilePhoneSchema, phoneNumberSchema } from '../common/phone.js';

const agencyRoleSchema = z.enum(['OWNER', 'MANAGER', 'DRIVER']).meta({
  description:
    'OWNER : titulaire (tous les droits, dont versements et nomination des gérants) ; MANAGER : gérant (gestion quotidienne, dont les chauffeurs) ; DRIVER : chauffeur (voit seulement ses missions)',
});

const agencyRolesSchema = z
  .array(agencyRoleSchema)
  .meta({ description: 'Rôles cumulés dans l’agence', example: ['OWNER', 'MANAGER'] });

const invitableRoleSchema = z.enum(['MANAGER', 'DRIVER']).meta({
  description:
    'Rôle proposé : MANAGER (gérant, invité par le titulaire seulement) ; DRIVER (chauffeur, invité par le titulaire ou un gérant)',
});

const agencyNameSchema = z
  .string()
  .trim()
  .min(2, '2 caractères minimum')
  .max(120, '120 caractères maximum')
  .meta({ example: 'Bénin Auto Location' });

const citySchema = z
  .string()
  .trim()
  .min(2, '2 caractères minimum')
  .max(80, '80 caractères maximum')
  .meta({ example: 'Cotonou' });

export const uuidParamSchema = z.uuid('identifiant invalide');

export const createAgencySchema = z
  .object({
    name: agencyNameSchema,
    phone: phoneNumberSchema,
    email: emailSchema.optional(),
    city: citySchema,
    selfManaged: z.boolean().meta({
      description:
        '« Gérerez-vous vous-même l’agence ? » Oui : le créateur est titulaire et gérant. Non : managerPhone obligatoire.',
    }),
    managerPhone: mobilePhoneSchema.optional().meta({
      description: 'Mobile du gérant à inviter, obligatoire si selfManaged vaut false',
    }),
  })
  .superRefine((body, ctx) => {
    if (!body.selfManaged && !body.managerPhone) {
      ctx.addIssue({
        code: 'custom',
        path: ['managerPhone'],
        message: 'numéro du gérant obligatoire',
      });
    }
  })
  .meta({ id: 'CreateAgencyRequest' });

export const updateAgencySchema = z
  .object({
    name: agencyNameSchema.optional(),
    phone: phoneNumberSchema.optional(),
    email: emailSchema.nullable().optional(),
    city: citySchema.optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'au moins un champ à modifier',
  })
  .meta({ id: 'UpdateAgencyRequest' });

export const agencySchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    phone: z.string().meta({ example: '+2290197000000' }),
    email: z.string().nullable(),
    city: z.string(),
    countryCode: z.string().meta({ example: 'BJ' }),
    status: z
      .enum(['PENDING_VERIFICATION', 'VERIFIED', 'SUSPENDED'])
      .meta({ description: 'Vérification des documents de l’agence : phase 2' }),
    myRoles: agencyRolesSchema,
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Agency' });

export const agencyListSchema = z.array(agencySchema).meta({ id: 'AgencyList' });

export const agencyMemberSchema = z
  .object({
    userId: z.uuid(),
    firstName: z.string(),
    lastName: z.string(),
    phone: z.string().nullable(),
    roles: agencyRolesSchema,
    joinedAt: z.iso.datetime(),
  })
  .meta({ id: 'AgencyMember' });

export const agencyMemberListSchema = z.array(agencyMemberSchema).meta({ id: 'AgencyMemberList' });

export const createInvitationSchema = z
  .object({ phone: mobilePhoneSchema, role: invitableRoleSchema })
  .meta({ id: 'CreateAgencyInvitationRequest' });

export const ownershipTransferSchema = z
  .object({
    newOwnerId: z.uuid('identifiant invalide').meta({
      description: 'Membre gérant, au numéro vérifié, qui devient titulaire',
    }),
    code: codeSchema.meta({ description: 'Code reçu par SMS par le titulaire', example: '482915' }),
  })
  .meta({ id: 'AgencyOwnershipTransferRequest' });

export const invitationSchema = z
  .object({
    id: z.uuid(),
    agency: z.object({ id: z.uuid(), name: z.string() }),
    phone: z.string(),
    role: invitableRoleSchema,
    invitedBy: z.object({ firstName: z.string(), lastName: z.string() }),
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'AgencyInvitation' });

export const invitationListSchema = z.array(invitationSchema).meta({ id: 'AgencyInvitationList' });

export type CreateAgencyInput = z.output<typeof createAgencySchema>;
export type UpdateAgencyInput = z.output<typeof updateAgencySchema>;
export type CreateInvitationInput = z.output<typeof createInvitationSchema>;
export type OwnershipTransferInput = z.output<typeof ownershipTransferSchema>;
