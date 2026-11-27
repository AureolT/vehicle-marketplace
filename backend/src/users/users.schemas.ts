import { z } from 'zod';
import { codeSchema, emailSchema, nameSchema, passwordSchema } from '../auth/auth.schemas.js';
import { mobilePhoneSchema } from '../common/phone.js';

export const updateProfileSchema = z
  .object({
    firstName: nameSchema('Prénom', 'Rodrigue').optional(),
    lastName: nameSchema('Nom', 'Houngbo').optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'au moins un champ à modifier',
  })
  .meta({ id: 'UpdateProfileRequest' });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128).optional().meta({
      description: 'Obligatoire si le compte a déjà un mot de passe',
      example: 'MonVoyage2026!',
    }),
    newPassword: passwordSchema,
  })
  .meta({ id: 'ChangePasswordRequest' });

export const verifyPhoneSchema = z.object({ code: codeSchema }).meta({ id: 'VerifyPhoneRequest' });

export const setPhoneSchema = z
  .object({ phone: mobilePhoneSchema })
  .meta({ id: 'SetPhoneRequest' });

export const emailChangeRequestSchema = z
  .object({ email: emailSchema })
  .meta({ id: 'EmailChangeRequest' });

export const emailChangeSchema = z
  .object({ email: emailSchema, code: codeSchema })
  .meta({ id: 'EmailChangeConfirmation' });

export type UpdateProfileInput = z.output<typeof updateProfileSchema>;
export type ChangePasswordInput = z.output<typeof changePasswordSchema>;
export type VerifyPhoneInput = z.output<typeof verifyPhoneSchema>;
export type EmailChangeInput = z.output<typeof emailChangeSchema>;
