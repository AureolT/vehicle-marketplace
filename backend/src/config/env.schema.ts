import { z } from 'zod';

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'doit être une URL postgresql://…' }),
  SWAGGER_ENABLED: z.stringbool().optional(),
  REDIS_URL: z.url({ protocol: /^rediss?$/, error: 'doit être une URL redis://…' }),
  OTP_SECRET: z.string().min(32, 'doit contenir au moins 32 caractères'),
  SMS_PROVIDER: z.enum(['console']).default('console'),
});

type RawEnv = z.output<typeof rawEnvSchema>;

export function applyDefaults(env: RawEnv) {
  return {
    ...env,
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
  };
}

export const envSchema = rawEnvSchema
  .refine((env) => !(env.NODE_ENV === 'production' && env.SMS_PROVIDER === 'console'), {
    path: ['SMS_PROVIDER'],
    message: 'le fournisseur « console » est interdit en production',
  })
  .transform(applyDefaults);

export type Env = z.output<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  // Une variable définie mais vide (ex. `${VAR}` non résolu en déploiement) vaut « absente ».
  const defined = Object.fromEntries(Object.entries(config).filter(([, value]) => value !== ''));
  const result = envSchema.safeParse(defined);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Configuration invalide :\n${details}`);
  }
  return result.data;
}
