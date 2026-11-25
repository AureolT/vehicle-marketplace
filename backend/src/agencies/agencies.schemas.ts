import { z } from 'zod';
import { emailSchema } from '../auth/auth.schemas.js';
import { mobilePhoneSchema, phoneNumberSchema } from '../common/phone.js';

const agencyRoleSchema = z.enum(['MANAGER', 'STAFF']).meta({
  description:
    'MANAGER : gérant (tous les droits) ; STAFF : gestionnaire (véhicules et réservations)',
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
    myRole: agencyRoleSchema,
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Agency' });

export const agencyListSchema = z.array(agencySchema).meta({ id: 'AgencyList' });

export const agencyMemberSchema = z
  .object({
    userId: z.uuid(),
    firstName: z.string(),
    lastName: z.string(),
    phone: z.string(),
    role: agencyRoleSchema,
    joinedAt: z.iso.datetime(),
  })
  .meta({ id: 'AgencyMember' });

export const agencyMemberListSchema = z.array(agencyMemberSchema).meta({ id: 'AgencyMemberList' });

export const updateMemberSchema = z
  .object({ role: agencyRoleSchema })
  .meta({ id: 'UpdateAgencyMemberRequest' });

export const createInvitationSchema = z
  .object({ phone: mobilePhoneSchema, role: agencyRoleSchema })
  .meta({ id: 'CreateAgencyInvitationRequest' });

export const invitationSchema = z
  .object({
    id: z.uuid(),
    agency: z.object({ id: z.uuid(), name: z.string() }),
    phone: z.string(),
    role: agencyRoleSchema,
    invitedBy: z.object({ firstName: z.string(), lastName: z.string() }),
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'AgencyInvitation' });

export const invitationListSchema = z.array(invitationSchema).meta({ id: 'AgencyInvitationList' });

export type CreateAgencyInput = z.output<typeof createAgencySchema>;
export type UpdateAgencyInput = z.output<typeof updateAgencySchema>;
export type UpdateMemberInput = z.output<typeof updateMemberSchema>;
export type CreateInvitationInput = z.output<typeof createInvitationSchema>;
