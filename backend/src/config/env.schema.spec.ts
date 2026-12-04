import { applyDefaults, validateEnv } from './env.schema.js';

const validEnv = {
  NODE_ENV: 'test',
  PORT: '3001',
  DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/db?schema=public',
  REDIS_URL: 'redis://:secret@127.0.0.1:6379/1',
  OTP_SECRET: 'x'.repeat(32),
  S3_BUCKET: 'fichiers-test',
  S3_ACCESS_KEY_ID: 'acces',
  S3_SECRET_ACCESS_KEY: 'secret',
};

const paymentDefaults = {
  PAYMENT_PROVIDER: 'development' as const,
  PAYMENT_CARD_ENABLED: false,
  PAYMENT_FEES_PAID_BY: 'PLATFORM' as const,
  PAYOUT_FEES_PAID_BY: 'PLATFORM' as const,
  PAYMENT_FEE_MOBILE_MONEY_BPS: 150,
  PAYOUT_FEE_BPS: 150,
  PAYMENT_MOBILE_MONEY_MAX_AMOUNT: 2_000_000,
  PAYMENT_GRACE_MINUTES: 15,
  PAYOUT_MAX_AMOUNT: 1_000_000,
  PAYOUT_MAX_ATTEMPTS: 3,
  PAYOUT_ACCOUNT_HOLD_HOURS: 24,
  INSPECTION_OPENS_DAYS_BEFORE: 1,
  VEHICLE_NOT_PROVIDED_AFTER_HOUR: 12,
  RETURN_RESPONSE_HOURS: 48,
  RETURN_INSPECTION_DEADLINE_HOURS: 48,
  REVIEW_WINDOW_DAYS: 14,
  REVIEW_REMINDER_DAYS: 7,
  REVIEW_MIN_FOR_AVERAGE: 3,
  BOOKING_RESPONSE_REMINDER_HOURS: 6,
  PAYMENT_REMINDER_HOURS: 3,
  DEPARTURE_REMINDER_HOUR: 18,
  RETURN_REMINDER_HOUR: 8,
  DISPUTE_WINDOW_DAYS: 7,
  DISPUTE_RESPONSE_HOURS: 48,
  DISPUTE_DECISION_DAYS: 5,
  FEEXPAY_API_URL: 'https://sandbox-api.feexpay.me',
};

const rawDefaults = {
  PORT: 3000,
  DATABASE_URL: validEnv.DATABASE_URL,
  REDIS_URL: validEnv.REDIS_URL,
  OTP_SECRET: validEnv.OTP_SECRET,
  SMS_PROVIDER: 'console' as const,
  EMAIL_PROVIDER: 'console' as const,
  EMAIL_FROM_NAME: 'Dohoun',
  STORAGE_PROVIDER: 's3' as const,
  S3_REGION: 'us-east-1',
  S3_FORCE_PATH_STYLE: true,
  FRONTEND_URL: 'http://localhost:3000',
  TRUST_PROXY: 0,
  BOOKING_COMMISSION_RATE_BPS: 1000,
  BETA_INVITE_ONLY: false,
  ...paymentDefaults,
};

describe('validateEnv', () => {
  it('accepte une configuration valide et applique les valeurs par défaut', () => {
    expect(validateEnv(validEnv)).toEqual({
      ...validEnv,
      PORT: 3001,
      SWAGGER_ENABLED: true,
      SMS_PROVIDER: 'console',
      EMAIL_PROVIDER: 'console',
      EMAIL_FROM_NAME: 'Dohoun',
      STORAGE_PROVIDER: 's3',
      S3_REGION: 'us-east-1',
      S3_FORCE_PATH_STYLE: true,
      FRONTEND_URL: 'http://localhost:3000',
      TRUST_PROXY: 0,
      BOOKING_COMMISSION_RATE_BPS: 1000,
      BETA_INVITE_ONLY: false,
      ...paymentDefaults,
    });
  });

  it('exige les accès FeexPay avec ce fournisseur', () => {
    expect(() => validateEnv({ ...validEnv, PAYMENT_PROVIDER: 'feexpay' })).toThrow(
      /FEEXPAY_API_KEY: obligatoire avec le fournisseur de paiement « feexpay »/,
    );
    expect(() =>
      validateEnv({
        ...validEnv,
        PAYMENT_PROVIDER: 'feexpay',
        FEEXPAY_API_KEY: 'test_key_x',
        FEEXPAY_SHOP_ID: 'boutique',
        FEEXPAY_WEBHOOK_SECRET: 'pas-un-secret',
      }),
    ).toThrow(/FEEXPAY_WEBHOOK_SECRET/);
    const env = validateEnv({
      ...validEnv,
      PAYMENT_PROVIDER: 'feexpay',
      PAYMENT_FEES_PAID_BY: 'RENTER',
      FEEXPAY_API_KEY: 'test_key_x',
      FEEXPAY_SHOP_ID: 'boutique',
      FEEXPAY_WEBHOOK_SECRET: 'fxp_whsec_x',
    });
    expect(env).toMatchObject({ PAYMENT_PROVIDER: 'feexpay', PAYMENT_FEES_PAID_BY: 'RENTER' });
  });

  it('interdit les paiements simulés et la recette FeexPay en production', () => {
    const production = {
      ...validEnv,
      NODE_ENV: 'production',
      SMS_PROVIDER: 'outbox',
      EMAIL_PROVIDER: 'outbox',
    };
    expect(() => validateEnv(production)).toThrow(
      /PAYMENT_PROVIDER: le fournisseur de paiement « development » est interdit en production/,
    );
    expect(() => validateEnv(production)).toThrow(
      /FEEXPAY_API_URL: l’API de recette FeexPay est interdite en production/,
    );
  });

  it('applique les valeurs par défaut de NODE_ENV et PORT', () => {
    const { NODE_ENV: _nodeEnv, PORT: _port, ...rest } = validEnv;
    const env = validateEnv(rest);
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
  });

  it('respecte SWAGGER_ENABLED quand il est fourni', () => {
    expect(validateEnv({ ...validEnv, SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED).toBe(false);
  });

  it('traite une variable vide comme absente', () => {
    const env = validateEnv({ ...validEnv, PORT: '', SWAGGER_ENABLED: '' });
    expect(env.PORT).toBe(3000);
    expect(env.SWAGGER_ENABLED).toBe(true);
    expect(() => validateEnv({ ...validEnv, DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
  });

  it.each([
    ['DATABASE_URL', { DATABASE_URL: undefined }],
    ['DATABASE_URL', { DATABASE_URL: 'mysql://user:pass@localhost/db' }],
    ['NODE_ENV', { NODE_ENV: 'staging' }],
    ['PORT', { PORT: '70000' }],
    ['SWAGGER_ENABLED', { SWAGGER_ENABLED: 'peut-etre' }],
    ['REDIS_URL', { REDIS_URL: undefined }],
    ['REDIS_URL', { REDIS_URL: 'http://127.0.0.1:6379' }],
    ['OTP_SECRET', { OTP_SECRET: 'trop-court' }],
    ['SMS_PROVIDER', { SMS_PROVIDER: 'inconnu' }],
    ['EMAIL_PROVIDER', { EMAIL_PROVIDER: 'inconnu' }],
  ])('refuse une valeur invalide pour %s', (name, override) => {
    expect(() => validateEnv({ ...validEnv, ...override })).toThrow(new RegExp(name));
  });

  it('exige les accès S3, et réserve le stockage en mémoire aux tests', () => {
    const { S3_BUCKET: _bucket, ...withoutBucket } = validEnv;
    expect(() => validateEnv(withoutBucket)).toThrow(
      /S3_BUCKET: obligatoire avec le stockage « s3 »/,
    );
    expect(validateEnv({ ...withoutBucket, STORAGE_PROVIDER: 'memory' }).STORAGE_PROVIDER).toBe(
      'memory',
    );
    expect(() =>
      validateEnv({ ...validEnv, NODE_ENV: 'development', STORAGE_PROVIDER: 'memory' }),
    ).toThrow(/STORAGE_PROVIDER: le stockage « memory » est réservé aux tests/);
  });

  it('réserve la boîte de test aux tests, avec un dossier', () => {
    const outbox = { SMS_PROVIDER: 'outbox', EMAIL_PROVIDER: 'outbox', OUTBOX_DIR: '/tmp/boite' };
    expect(validateEnv({ ...validEnv, ...outbox, NODE_ENV: 'test' })).toMatchObject(outbox);
    expect(() => validateEnv({ ...validEnv, ...outbox, NODE_ENV: 'development' })).toThrow(
      /SMS_PROVIDER: le fournisseur « outbox » est réservé aux tests/,
    );
    expect(() => validateEnv({ ...validEnv, NODE_ENV: 'test', SMS_PROVIDER: 'outbox' })).toThrow(
      /OUTBOX_DIR: obligatoire avec le fournisseur « outbox »/,
    );
  });

  it('exige les accès Brevo et BulkGate avec ces fournisseurs, et un expéditeur SMS valide', () => {
    const providers = { EMAIL_PROVIDER: 'brevo', SMS_PROVIDER: 'bulkgate' };
    for (const key of [
      'BREVO_API_KEY',
      'EMAIL_FROM_ADDRESS',
      'BULKGATE_APPLICATION_ID',
      'BULKGATE_APPLICATION_TOKEN',
    ]) {
      expect(() => validateEnv({ ...validEnv, ...providers })).toThrow(
        new RegExp(`${key}: obligatoire avec le fournisseur`),
      );
    }
    const complete = {
      ...validEnv,
      ...providers,
      NODE_ENV: 'production',
      PAYMENT_PROVIDER: 'feexpay',
      FEEXPAY_API_URL: 'https://api-v2.feexpay.me',
      FEEXPAY_API_KEY: 'cle',
      FEEXPAY_SHOP_ID: 'boutique',
      FEEXPAY_WEBHOOK_SECRET: 'fxp_whsec_secret',
      BREVO_API_KEY: 'xkeysib-cle',
      EMAIL_FROM_ADDRESS: 'notifications@dohoun.test',
      BULKGATE_APPLICATION_ID: '451',
      BULKGATE_APPLICATION_TOKEN: 'jeton',
      SMS_SENDER_ID: 'Dohoun',
    };
    expect(validateEnv(complete)).toMatchObject({
      EMAIL_FROM_NAME: 'Dohoun',
      SMS_SENDER_ID: 'Dohoun',
    });
    for (const senderId of ['Dohoun Location', 'Dohoùn', '2290']) {
      expect(() => validateEnv({ ...complete, SMS_SENDER_ID: senderId })).toThrow(/SMS_SENDER_ID/);
    }
    expect(() => validateEnv({ ...complete, BULKGATE_APPLICATION_ID: 'abc' })).toThrow(
      /BULKGATE_APPLICATION_ID: identifiant numérique/,
    );
  });

  it('interdit les fournisseurs SMS et e-mail « console » en production', () => {
    expect(() => validateEnv({ ...validEnv, NODE_ENV: 'production' })).toThrow(
      /SMS_PROVIDER: le fournisseur « console » est interdit en production/,
    );
    expect(() => validateEnv({ ...validEnv, NODE_ENV: 'production' })).toThrow(
      /EMAIL_PROVIDER: le fournisseur « console » est interdit en production/,
    );
  });
});

describe('applyDefaults', () => {
  it('active Swagger hors production et le désactive en production', () => {
    expect(applyDefaults({ ...rawDefaults, NODE_ENV: 'development' }).SWAGGER_ENABLED).toBe(true);
    expect(applyDefaults({ ...rawDefaults, NODE_ENV: 'production' }).SWAGGER_ENABLED).toBe(false);
  });

  it('respecte une valeur explicite en production', () => {
    expect(
      applyDefaults({ ...rawDefaults, NODE_ENV: 'production', SWAGGER_ENABLED: true })
        .SWAGGER_ENABLED,
    ).toBe(true);
  });
});

describe('validateEnv — connexion Google', () => {
  const google = {
    GOOGLE_CLIENT_ID: 'client-id.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/v1/auth/google/callback',
  };

  it('accepte une configuration sans Google', () => {
    expect(validateEnv(validEnv).GOOGLE_CLIENT_ID).toBeUndefined();
  });

  it('accepte une configuration Google complète', () => {
    expect(validateEnv({ ...validEnv, ...google }).GOOGLE_CLIENT_ID).toBe(google.GOOGLE_CLIENT_ID);
  });

  it('refuse une configuration Google partielle en nommant les variables manquantes', () => {
    expect(() => validateEnv({ ...validEnv, GOOGLE_CLIENT_ID: google.GOOGLE_CLIENT_ID })).toThrow(
      /GOOGLE_CLIENT_SECRET: obligatoire[\s\S]*GOOGLE_REDIRECT_URI: obligatoire/,
    );
  });

  it('exige que le rappel d’avis parte avant la fin du délai pour écrire', () => {
    expect(() =>
      validateEnv({ ...validEnv, REVIEW_WINDOW_DAYS: '7', REVIEW_REMINDER_DAYS: '7' }),
    ).toThrow(/REVIEW_REMINDER_DAYS: le rappel d’avis doit partir avant la fin du délai/);
    expect(
      validateEnv({ ...validEnv, REVIEW_WINDOW_DAYS: '10', REVIEW_REMINDER_DAYS: '5' }),
    ).toMatchObject({ REVIEW_WINDOW_DAYS: 10, REVIEW_REMINDER_DAYS: 5 });
  });

  it('exige que la réponse à un litige arrive avant la décision visée', () => {
    expect(() =>
      validateEnv({ ...validEnv, DISPUTE_RESPONSE_HOURS: '48', DISPUTE_DECISION_DAYS: '2' }),
    ).toThrow(
      /DISPUTE_RESPONSE_HOURS: la réponse de l’autre partie doit arriver avant la décision/,
    );
    expect(
      validateEnv({ ...validEnv, DISPUTE_RESPONSE_HOURS: '24', DISPUTE_DECISION_DAYS: '2' }),
    ).toMatchObject({ DISPUTE_RESPONSE_HOURS: 24, DISPUTE_DECISION_DAYS: 2 });
  });
});
