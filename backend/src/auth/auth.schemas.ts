import { z } from 'zod';
import { mobilePhoneSchema } from '../common/phone.js';

const codeSchema = z
  .string()
  .regex(/^\d{6}$/, 'le code contient 6 chiffres')
  .meta({ description: 'Code reçu par SMS', example: '482915' });

export const passwordSchema = z
  .string()
  .min(8, '8 caractères minimum')
  .max(128, '128 caractères maximum')
  .meta({ description: 'Mot de passe (8 à 128 caractères)', example: 'MonVoyage2026!' });

export const nameSchema = (description: string, example: string) =>
  z
    .string()
    .trim()
    .min(1, 'obligatoire')
    .max(80, '80 caractères maximum')
    .meta({ description, example });

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('adresse e-mail invalide').max(254))
  .meta({ description: 'Adresse e-mail (facultative)', example: 'rodrigue@example.com' });

export const phoneRequestSchema = z
  .object({ phone: mobilePhoneSchema })
  .meta({ id: 'PhoneRequest' });

export const signupSchema = z
  .object({
    phone: mobilePhoneSchema,
    code: codeSchema,
    password: passwordSchema,
    firstName: nameSchema('Prénom', 'Rodrigue'),
    lastName: nameSchema('Nom', 'Houngbo'),
    email: emailSchema.optional(),
  })
  .meta({ id: 'SignupRequest' });

export const loginSchema = z
  .object({
    phone: mobilePhoneSchema,
    password: z.string().min(1, 'obligatoire').max(128).meta({ example: 'MonVoyage2026!' }),
  })
  .meta({ id: 'LoginRequest' });

export const passwordResetSchema = z
  .object({ phone: mobilePhoneSchema, code: codeSchema, password: passwordSchema })
  .meta({ id: 'PasswordResetRequest' });

export const userProfileSchema = z
  .object({
    id: z.uuid(),
    phone: z.string().meta({ example: '+2290197000000' }),
    email: z.string().nullable().meta({ example: 'rodrigue@example.com' }),
    firstName: z.string().meta({ example: 'Rodrigue' }),
    lastName: z.string().meta({ example: 'Houngbo' }),
    roles: z.array(z.enum(['RENTER', 'OWNER', 'ADMIN'])).meta({ example: ['RENTER'] }),
    hasPassword: z
      .boolean()
      .meta({ description: 'Faux pour un compte créé avec Google sans mot de passe' }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'UserProfile', description: "Profil de l'utilisateur connecté" });

export const codeRequestAcceptedSchema = z.object({ message: z.string() }).meta({
  id: 'CodeRequestAccepted',
  example: { message: 'Si ce numéro peut recevoir un code, un SMS vient de lui être envoyé.' },
});

export type SignupInput = z.output<typeof signupSchema>;
export type LoginInput = z.output<typeof loginSchema>;
export type PasswordResetInput = z.output<typeof passwordResetSchema>;

export const googleCompleteSchema = z
  .object({
    phone: mobilePhoneSchema,
    code: codeSchema,
    firstName: nameSchema('Prénom (si Google ne le fournit pas)', 'Aïcha').optional(),
    lastName: nameSchema('Nom (si Google ne le fournit pas)', 'Dossou').optional(),
  })
  .meta({ id: 'GoogleCompleteRequest' });

export const googlePendingSchema = z
  .object({
    firstName: z.string().nullable().meta({ example: 'Aïcha' }),
    lastName: z.string().nullable().meta({ example: 'Dossou' }),
    email: z.string().nullable().meta({ example: 'aicha@gmail.com' }),
  })
  .meta({
    id: 'GooglePendingSignup',
    description: 'Informations transmises par Google, en attente de vérification du téléphone',
  });

export type GoogleCompleteInput = z.output<typeof googleCompleteSchema>;
