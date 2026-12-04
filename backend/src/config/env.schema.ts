import { z } from 'zod';

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'doit être une URL postgresql://…' }),
  SWAGGER_ENABLED: z.stringbool().optional(),
  REDIS_URL: z.url({ protocol: /^rediss?$/, error: 'doit être une URL redis://…' }),
  OTP_SECRET: z.string().min(32, 'doit contenir au moins 32 caractères'),
  SMS_PROVIDER: z.enum(['console', 'outbox', 'bulkgate']).default('console'),
  EMAIL_PROVIDER: z.enum(['console', 'outbox', 'brevo']).default('console'),
  // Brevo (EMAIL_PROVIDER=brevo) : clé d'API et expéditeur d'un domaine authentifié (SPF, DKIM, DMARC).
  BREVO_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM_ADDRESS: z.email().optional(),
  EMAIL_FROM_NAME: z.string().min(1).max(70).default('Dohoun'),
  EMAIL_REPLY_TO: z.email().optional(),
  // BulkGate (SMS_PROVIDER=bulkgate) : application de l'API et expéditeur enregistré (11 caractères au plus).
  BULKGATE_APPLICATION_ID: z.string().regex(/^\d+$/, 'identifiant numérique').optional(),
  BULKGATE_APPLICATION_TOKEN: z.string().min(1).optional(),
  SMS_SENDER_ID: z
    .string()
    .regex(
      /^(?=.*[A-Za-z])[A-Za-z0-9 ._-]{1,11}$/,
      '11 caractères au plus, sans accent, une lettre au moins',
    )
    .optional(),
  OUTBOX_DIR: z.string().min(1).optional(),
  STORAGE_PROVIDER: z.enum(['s3', 'memory']).default('s3'),
  S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(3).optional(),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  S3_FORCE_PATH_STYLE: z.stringbool().default(true),
  // Surveillance (MISE_EN_PRODUCTION.md, « Surveillance ») : journaux, suivi des erreurs, alertes.
  LOG_FORMAT: z.enum(['json', 'text']).optional(),
  SENTRY_DSN: z.url({ protocol: /^https$/ }).optional(),
  SENTRY_ENVIRONMENT: z.string().min(1).max(64).optional(),
  APP_VERSION: z.string().min(1).max(64).optional(),
  // Bêta fermée (CU-BETA-01) : création de compte sur invitation, adresse pour demander un code.
  BETA_INVITE_ONLY: z.stringbool().default(false),
  CONTACT_EMAIL: z.email().optional(),
  FRONTEND_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  GOOGLE_REDIRECT_URI: z.url({ protocol: /^https?$/ }).optional(),
  BOOKING_COMMISSION_RATE_BPS: z.coerce.number().int().min(0).max(10000).default(1000),
  // Paiements (PAIEMENTS.md, « Réglages ») : modifiables sans toucher au code, figés sur chaque opération.
  PAYMENT_PROVIDER: z.enum(['development', 'feexpay']).default('development'),
  PAYMENT_CARD_ENABLED: z.stringbool().default(false),
  PAYMENT_FEES_PAID_BY: z.enum(['PLATFORM', 'RENTER']).default('PLATFORM'),
  PAYOUT_FEES_PAID_BY: z.enum(['PLATFORM', 'BENEFICIARY']).default('PLATFORM'),
  PAYMENT_FEE_MOBILE_MONEY_BPS: z.coerce.number().int().min(0).max(10000).default(150),
  PAYOUT_FEE_BPS: z.coerce.number().int().min(0).max(10000).default(150),
  PAYMENT_MOBILE_MONEY_MAX_AMOUNT: z.coerce.number().int().min(100).default(2_000_000),
  PAYMENT_GRACE_MINUTES: z.coerce.number().int().min(0).max(120).default(15),
  PAYOUT_MAX_AMOUNT: z.coerce.number().int().min(1000).default(1_000_000),
  PAYOUT_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  PAYOUT_ACCOUNT_HOLD_HOURS: z.coerce.number().int().min(0).max(168).default(24),
  // États des lieux (ETATS_DES_LIEUX.md, « Réglages »).
  INSPECTION_OPENS_DAYS_BEFORE: z.coerce.number().int().min(0).max(7).default(1),
  VEHICLE_NOT_PROVIDED_AFTER_HOUR: z.coerce.number().int().min(0).max(23).default(12),
  RETURN_RESPONSE_HOURS: z.coerce.number().int().min(1).max(336).default(48),
  RETURN_INSPECTION_DEADLINE_HOURS: z.coerce.number().int().min(1).max(336).default(48),
  // Avis et rappels (AVIS.md, « Réglages »).
  REVIEW_WINDOW_DAYS: z.coerce.number().int().min(1).max(60).default(14),
  REVIEW_REMINDER_DAYS: z.coerce.number().int().min(1).max(59).default(7),
  REVIEW_MIN_FOR_AVERAGE: z.coerce.number().int().min(1).max(20).default(3),
  BOOKING_RESPONSE_REMINDER_HOURS: z.coerce.number().int().min(1).max(23).default(6),
  PAYMENT_REMINDER_HOURS: z.coerce.number().int().min(1).max(11).default(3),
  DEPARTURE_REMINDER_HOUR: z.coerce.number().int().min(0).max(23).default(18),
  RETURN_REMINDER_HOUR: z.coerce.number().int().min(0).max(23).default(8),
  // Litiges (ADMINISTRATION.md, « Réglages »).
  DISPUTE_WINDOW_DAYS: z.coerce.number().int().min(1).max(60).default(7),
  DISPUTE_RESPONSE_HOURS: z.coerce.number().int().min(1).max(168).default(48),
  DISPUTE_DECISION_DAYS: z.coerce.number().int().min(1).max(30).default(5),
  FEEXPAY_API_URL: z.url({ protocol: /^https$/ }).default('https://sandbox-api.feexpay.me'),
  FEEXPAY_API_KEY: z.string().min(1).optional(),
  FEEXPAY_SHOP_ID: z.string().min(1).optional(),
  FEEXPAY_WEBHOOK_SECRET: z.string().startsWith('fxp_whsec_').optional(),
});

const FEEXPAY_KEYS = ['FEEXPAY_API_KEY', 'FEEXPAY_SHOP_ID', 'FEEXPAY_WEBHOOK_SECRET'] as const;

const GOOGLE_KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'] as const;

const BREVO_KEYS = ['BREVO_API_KEY', 'EMAIL_FROM_ADDRESS'] as const;

const BULKGATE_KEYS = ['BULKGATE_APPLICATION_ID', 'BULKGATE_APPLICATION_TOKEN'] as const;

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
  .refine((env) => !(env.NODE_ENV === 'production' && env.PAYMENT_PROVIDER === 'development'), {
    path: ['PAYMENT_PROVIDER'],
    message: 'le fournisseur de paiement « development » est interdit en production',
  })
  .refine((env) => !(env.NODE_ENV === 'production' && env.FEEXPAY_API_URL.includes('sandbox')), {
    path: ['FEEXPAY_API_URL'],
    message: 'l’API de recette FeexPay est interdite en production',
  })
  .refine((env) => env.REVIEW_REMINDER_DAYS < env.REVIEW_WINDOW_DAYS, {
    path: ['REVIEW_REMINDER_DAYS'],
    message: 'le rappel d’avis doit partir avant la fin du délai pour écrire',
  })
  .refine((env) => env.DISPUTE_RESPONSE_HOURS < env.DISPUTE_DECISION_DAYS * 24, {
    path: ['DISPUTE_RESPONSE_HOURS'],
    message: 'la réponse de l’autre partie doit arriver avant la décision visée',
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
    if (env.PAYMENT_PROVIDER === 'feexpay') {
      for (const key of FEEXPAY_KEYS.filter((k) => env[k] === undefined)) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'obligatoire avec le fournisseur de paiement « feexpay »',
        });
      }
    }
    const providerKeys = [
      ...(env.EMAIL_PROVIDER === 'brevo' ? BREVO_KEYS.map((key) => [key, 'brevo'] as const) : []),
      ...(env.SMS_PROVIDER === 'bulkgate'
        ? BULKGATE_KEYS.map((key) => [key, 'bulkgate'] as const)
        : []),
    ];
    for (const [key, provider] of providerKeys.filter(([key]) => env[key] === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: [key],
        message: `obligatoire avec le fournisseur « ${provider} »`,
      });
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
