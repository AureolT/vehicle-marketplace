import { z } from 'zod';

export const emailFamilySchema = z
  .enum(['ACCOUNT', 'BOOKINGS', 'PAYMENTS', 'INSPECTIONS', 'REMINDERS', 'REVIEWS'])
  .meta({
    id: 'EmailFamily',
    description:
      'Famille d’e-mails. Seules REMINDERS (rappels) et REVIEWS (avis) se coupent ; les autres partent toujours',
  });

export const emailPreferenceSchema = z
  .object({
    family: emailFamilySchema,
    label: z.string().meta({ example: 'Rappels' }),
    description: z.string(),
    optional: z.boolean().meta({ description: 'false : toujours envoyés' }),
    enabled: z.boolean(),
  })
  .meta({ id: 'EmailPreference' });

export const emailPreferencesSchema = z
  .object({ families: z.array(emailPreferenceSchema) })
  .meta({ id: 'EmailPreferences' });

export const updateEmailPreferenceSchema = z
  .object({ enabled: z.boolean() })
  .strict()
  .meta({ id: 'UpdateEmailPreference' });
export type UpdateEmailPreference = z.infer<typeof updateEmailPreferenceSchema>;

const token = z
  .string()
  .min(1)
  .max(200)
  .meta({ description: 'Jeton du lien en bas de l’e-mail (`jeton`)' });

export const unsubscribeQuerySchema = z.object({ token });
export type UnsubscribeQuery = z.output<typeof unsubscribeQuerySchema>;

export const unsubscribeSchema = z
  .object({
    token,
    enabled: z
      .boolean()
      .default(false)
      .meta({ description: 'false : couper (par défaut) ; true : rétablir' }),
  })
  .strict()
  .meta({ id: 'Unsubscribe' });
export type Unsubscribe = z.output<typeof unsubscribeSchema>;

export const unsubscribeStateSchema = z
  .object({
    family: emailFamilySchema,
    label: z.string(),
    enabled: z.boolean(),
  })
  .meta({ id: 'UnsubscribeState', description: 'Sans adresse ni nom' });
