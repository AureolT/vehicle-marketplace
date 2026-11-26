import { z } from 'zod';
import { codeSchema, emailSchema, nameSchema, passwordSchema } from '../auth/auth.schemas.js';

export const updateProfileSchema = z
  .object({
    firstName: nameSchema('Prénom', 'Rodrigue').optional(),
    lastName: nameSchema('Nom', 'Houngbo').optional(),
    email: emailSchema
      .optional()
      .meta({ description: 'Adresse e-mail. Une nouvelle adresse est à vérifier.' }),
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

export type UpdateProfileInput = z.output<typeof updateProfileSchema>;
export type ChangePasswordInput = z.output<typeof changePasswordSchema>;
export type VerifyPhoneInput = z.output<typeof verifyPhoneSchema>;
