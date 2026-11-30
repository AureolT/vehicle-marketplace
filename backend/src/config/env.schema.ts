import { z } from 'zod';

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'doit être une URL postgresql://…' }),
  SWAGGER_ENABLED: z.stringbool().optional(),
  REDIS_URL: z.url({ protocol: /^rediss?$/, error: 'doit être une URL redis://…' }),
  OTP_SECRET: z.string().min(32, 'doit contenir au moins 32 caractères'),
  SMS_PROVIDER: z.enum(['console', 'outbox']).default('console'),
  EMAIL_PROVIDER: z.enum(['console', 'outbox']).default('console'),
  OUTBOX_DIR: z.string().min(1).optional(),
  STORAGE_PROVIDER: z.enum(['s3', 'memory']).default('s3'),
  S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(3).optional(),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  S3_FORCE_PATH_STYLE: z.stringbool().default(true),
  FRONTEND_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  GOOGLE_REDIRECT_URI: z.url({ protocol: /^https?$/ }).optional(),
  BOOKING_COMMISSION_RATE_BPS: z.coerce.number().int().min(0).max(10000).default(1000),
});

const GOOGLE_KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'] as const;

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
  .refine((env) => !(env.NODE_ENV === 'production' && env.EMAIL_PROVIDER === 'console'), {
    path: ['EMAIL_PROVIDER'],
    message: 'le fournisseur « console » est interdit en production',
  })
  .superRefine((env, ctx) => {
    if (env.STORAGE_PROVIDER === 'memory' && env.NODE_ENV !== 'test') {
      ctx.addIssue({
        code: 'custom',
        path: ['STORAGE_PROVIDER'],
        message: 'le stockage « memory » est réservé aux tests (NODE_ENV=test)',
      });
    }
    if (env.STORAGE_PROVIDER === 's3') {
      for (const key of ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'obligatoire avec le stockage « s3 »',
          });
        }
      }
    }
    for (const key of ['SMS_PROVIDER', 'EMAIL_PROVIDER'] as const) {
      if (env[key] !== 'outbox') continue;
      if (env.NODE_ENV !== 'test') {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'le fournisseur « outbox » est réservé aux tests (NODE_ENV=test)',
        });
      }
      if (!env.OUTBOX_DIR) {
        ctx.addIssue({
          code: 'custom',
          path: ['OUTBOX_DIR'],
          message: 'obligatoire avec le fournisseur « outbox »',
        });
      }
    }
    const defined = GOOGLE_KEYS.filter((key) => env[key] !== undefined);
    if (defined.length > 0 && defined.length < GOOGLE_KEYS.length) {
      for (const key of GOOGLE_KEYS.filter((k) => env[k] === undefined)) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'obligatoire dès que la connexion Google est configurée',
        });
      }
    }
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
