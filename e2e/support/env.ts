import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const E2E_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT_DIR = join(E2E_DIR, '..');
export const OUTBOX_DIR = join(E2E_DIR, '.outbox');

export const API_PORT = 4100;
export const SITE_PORT = 3100;
export const API_URL = `http://localhost:${API_PORT}`;
export const SITE_URL = `http://localhost:${SITE_PORT}`;

// En local, les accès à la base de test viennent de backend/.env.test ; en CI, de l'environnement du job.
function readEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  return Object.fromEntries(
    readFileSync(path, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#') && line.includes('='))
      .map((line) => {
        const index = line.indexOf('=');
        return [line.slice(0, index), line.slice(index + 1)];
      }),
  );
}

const fileEnv = readEnvFile(join(ROOT_DIR, 'backend', '.env.test'));

function required(name: string): string {
  const value = process.env[name] ?? fileEnv[name];
  if (!value) throw new Error(`Variable ${name} manquante (backend/.env.test ou environnement).`);
  return value;
}

export function backendEnv() {
  const databaseUrl = required('DATABASE_URL');
  if (!new URL(databaseUrl).pathname.endsWith('_test')) {
    throw new Error(
      'Les tests du navigateur doivent utiliser une base dont le nom finit par _test.',
    );
  }
  return {
    NODE_ENV: 'test',
    PORT: String(API_PORT),
    DATABASE_URL: databaseUrl,
    REDIS_URL: required('REDIS_URL'),
    OTP_SECRET: required('OTP_SECRET'),
    SMS_PROVIDER: 'outbox',
    EMAIL_PROVIDER: 'outbox',
    STORAGE_PROVIDER: 'memory',
    OUTBOX_DIR,
    FRONTEND_URL: SITE_URL,
    TRUST_PROXY: '1',
    SWAGGER_ENABLED: 'false',
    // Paiements simulés (fournisseur de développement), carte comprise.
    PAYMENT_PROVIDER: 'development',
    PAYMENT_CARD_ENABLED: 'true',
  };
}
