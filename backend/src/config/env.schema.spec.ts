import { validateEnv } from './env.schema.js';

const validEnv = {
  NODE_ENV: 'test',
  PORT: '3001',
  DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/db?schema=public',
};

describe('validateEnv', () => {
  it('accepte une configuration valide et convertit PORT en nombre', () => {
    const env = validateEnv(validEnv);
    expect(env).toEqual({ ...validEnv, PORT: 3001, SWAGGER_ENABLED: true });
  });

  it('active Swagger par défaut hors production et le désactive en production', () => {
    expect(validateEnv({ ...validEnv, NODE_ENV: 'development' }).SWAGGER_ENABLED).toBe(true);
    expect(validateEnv({ ...validEnv, NODE_ENV: 'production' }).SWAGGER_ENABLED).toBe(false);
  });

  it('respecte SWAGGER_ENABLED quand il est fourni', () => {
    expect(
      validateEnv({ ...validEnv, NODE_ENV: 'production', SWAGGER_ENABLED: 'true' }).SWAGGER_ENABLED,
    ).toBe(true);
    expect(validateEnv({ ...validEnv, SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED).toBe(false);
  });

  it('traite une variable vide comme absente', () => {
    const env = validateEnv({ ...validEnv, NODE_ENV: 'production', PORT: '', SWAGGER_ENABLED: '' });
    expect(env.PORT).toBe(3000);
    expect(env.SWAGGER_ENABLED).toBe(false);
    expect(() => validateEnv({ ...validEnv, DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
  });

  it('refuse un SWAGGER_ENABLED non booléen', () => {
    expect(() => validateEnv({ ...validEnv, SWAGGER_ENABLED: 'peut-etre' })).toThrow(
      /SWAGGER_ENABLED/,
    );
  });

  it('applique les valeurs par défaut de NODE_ENV et PORT', () => {
    const env = validateEnv({ DATABASE_URL: validEnv.DATABASE_URL });
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
  });

  it('refuse une configuration sans DATABASE_URL', () => {
    expect(() => validateEnv({ NODE_ENV: 'test' })).toThrow(/DATABASE_URL/);
  });

  it('refuse une DATABASE_URL qui ne pointe pas vers PostgreSQL', () => {
    expect(() =>
      validateEnv({ ...validEnv, DATABASE_URL: 'mysql://user:pass@localhost/db' }),
    ).toThrow(/DATABASE_URL/);
  });

  it('refuse un NODE_ENV inconnu', () => {
    expect(() => validateEnv({ ...validEnv, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('refuse un PORT hors limites', () => {
    expect(() => validateEnv({ ...validEnv, PORT: '70000' })).toThrow(/PORT/);
  });
});
