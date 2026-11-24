import { validateEnv } from './env.schema.js';

const validEnv = {
  NODE_ENV: 'test',
  PORT: '3001',
  DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/db?schema=public',
};

describe('validateEnv', () => {
  it('accepte une configuration valide et convertit PORT en nombre', () => {
    const env = validateEnv(validEnv);
    expect(env).toEqual({ ...validEnv, PORT: 3001 });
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
