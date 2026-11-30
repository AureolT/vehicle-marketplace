import { spawnSync } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Redis } from 'ioredis';
import pg from 'pg';
import { backendEnv, OUTBOX_DIR, ROOT_DIR } from './env.ts';

const TABLES = [
  'agency_invitations',
  'agency_members',
  'agencies',
  'otp_challenges',
  'audit_events',
  'sessions',
  'auth_identities',
  'user_roles',
  'users',
];

export default async function globalSetup(): Promise<void> {
  const env = backendEnv();
  const migrate = spawnSync(
    'pnpm',
    ['--filter', 'backend', 'exec', 'prisma', 'migrate', 'deploy'],
    {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: { ...process.env, ...env },
    },
  );
  if (migrate.status !== 0) throw new Error('Migrations de la base de test impossibles.');

  const client = new pg.Client({ connectionString: env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(`TRUNCATE TABLE ${TABLES.join(', ')} CASCADE`);
  } finally {
    await client.end();
  }

  // Les limites d'envoi (Redis) s'appliquent à l'adresse du navigateur de test : on repart de zéro.
  const redis = new Redis(env.REDIS_URL, { lazyConnect: true });
  await redis.connect();
  try {
    if (![1, 3].includes(redis.options.db ?? 0)) {
      throw new Error('Redis de test attendu sur la base 1 ou 3.');
    }
    await redis.flushdb();
  } finally {
    redis.disconnect();
  }

  await rm(join(OUTBOX_DIR), { recursive: true, force: true });
}
