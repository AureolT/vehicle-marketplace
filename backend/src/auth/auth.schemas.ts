import { z } from 'zod';
import { invitationCodeInputSchema } from '../beta/beta.schemas.js';
import {
  DIGITS_ONLY,
  hasOnlyPhoneDigits,
  mobilePhoneSchema,
  normalizeMobilePhone,
} from '../common/phone.js';

export const codeSchema = z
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
  .meta({ description: 'Adresse e-mail', example: 'rodrigue@example.com' });

export const phoneRequestSchema = z
  .object({ phone: mobilePhoneSchema })
  .meta({ id: 'PhoneRequest' });

export const signupSchema = z
  .object({
    firstName: nameSchema('Prénom', 'Rodrigue'),
    lastName: nameSchema('Nom', 'Houngbo'),
    email: emailSchema,
    password: passwordSchema,
    invitationCode: invitationCodeInputSchema.optional(),
    invitationPhone: mobilePhoneSchema.optional().meta({
      description:
        'Bêta fermée, sans code : numéro invité par une agence (invitation en attente). Il reste à vérifier après l’inscription',
      example: '+2290197000000',
    }),
  })
  .meta({ id: 'SignupRequest' });

export type LoginIdentifier = { kind: 'email' | 'phone'; value: string };

const loginIdentifierSchema = z
  .string()
  .trim()
  .min(1, 'obligatoire')
  .max(254)
  .transform((value, ctx): LoginIdentifier => {
    if (value.includes('@')) {
      const email = emailSchema.safeParse(value);
      if (email.success) return { kind: 'email', value: email.data };
      ctx.addIssue({ code: 'custom', message: 'adresse e-mail invalide' });
      return z.NEVER;
    }
    if (!hasOnlyPhoneDigits(value)) {
      ctx.addIssue({ code: 'custom', message: DIGITS_ONLY });
      return z.NEVER;
    }
    const phone = normalizeMobilePhone(value);
    if (phone) return { kind: 'phone', value: phone };
    ctx.addIssue({ code: 'custom', message: 'numéro de mobile invalide' });
    return z.NEVER;
  })
  .meta({
    description: 'Adresse e-mail ou numéro de mobile',
    example: 'rodrigue@example.com',
  });

export const identifierRequestSchema = z
  .object({ identifier: loginIdentifierSchema })
  .meta({ id: 'IdentifierRequest' });

export const emailVerificationSchema = z
  .object({ identifier: loginIdentifierSchema, code: codeSchema })
  .meta({ id: 'EmailVerificationRequest' });

export const loginSchema = z
  .object({
    identifier: loginIdentifierSchema,
    password: z.string().min(1, 'obligatoire').max(128).meta({ example: 'MonVoyage2026!' }),
  })
  .meta({ id: 'LoginRequest' });

export const passwordResetSchema = z
  .object({ identifier: loginIdentifierSchema, code: codeSchema, password: passwordSchema })
  .meta({ id: 'PasswordResetRequest' });

export const userProfileSchema = z
  .object({
    id: z.uuid(),
    phone: z
      .string()
      .nullable()
      .meta({ description: 'Mobile, demandé quand il sert', example: '+2290197000000' }),
    phoneVerified: z.boolean().meta({ description: 'Numéro confirmé par un code SMS' }),
    email: z.string().meta({ example: 'rodrigue@example.com' }),
    emailVerified: z.boolean().meta({ description: 'Adresse e-mail confirmée' }),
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
  example: { message: 'Si un compte correspond, un code vient de lui être envoyé.' },
});

export type SignupInput = z.output<typeof signupSchema>;
export type LoginInput = z.output<typeof loginSchema>;
export type PasswordResetInput = z.output<typeof passwordResetSchema>;
export type EmailVerificationInput = z.output<typeof emailVerificationSchema>;

export const googleStartQuerySchema = z.object({
  suite: z.string().max(200).optional().meta({
    description: 'Page du site où revenir après la connexion',
    example: '/compte/agences',
  }),
  invitation: invitationCodeInputSchema.optional().meta({
    description: 'Bêta fermée : code d’invitation, utilisé si la connexion crée un compte',
  }),
  invitationPhone: mobilePhoneSchema.optional().meta({
    description: 'Bêta fermée, sans code : numéro invité par une agence',
  }),
});

export type GoogleStartQuery = z.output<typeof googleStartQuerySchema>;

export const googleCompleteSchema = z
  .object({
    firstName: nameSchema('Prénom (si Google ne le fournit pas)', 'Aïcha'),
    lastName: nameSchema('Nom (si Google ne le fournit pas)', 'Dossou'),
  })
  .meta({ id: 'GoogleCompleteRequest' });

export const googlePendingSchema = z
  .object({
    firstName: z.string().nullable().meta({ example: 'Aïcha' }),
    lastName: z.string().nullable().meta({ example: 'Dossou' }),
    email: z.string().meta({ example: 'aicha@gmail.com' }),
  })
  .meta({
    id: 'GooglePendingSignup',
    description: 'Informations transmises par Google, en attente du prénom ou du nom',
  });

export type GoogleCompleteInput = z.output<typeof googleCompleteSchema>;
