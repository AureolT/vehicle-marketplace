import type { INestApplication } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { REDIS } from '../../src/redis/redis.constants.js';

// Bases Redis réservées aux tests (1 : copie principale et CI, 3 : seconde copie de travail).
const TEST_REDIS_DBS = [1, 3];

function testRedis(app: INestApplication): Redis {
  const redis = app.get<Redis>(REDIS);
  if (!TEST_REDIS_DBS.includes(redis.options.db ?? 0)) {
    throw new Error(`Réinitialisation refusée sur la base Redis ${redis.options.db}`);
  }
  return redis;
}

export async function resetState(app: INestApplication): Promise<void> {
  const prisma = app.get(PrismaService);
  const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
  if (!db.endsWith('_test')) {
    throw new Error(`Réinitialisation refusée sur la base « ${db} »`);
  }
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE agency_invitations, agency_members, agencies, otp_challenges, audit_events, sessions, user_roles, users CASCADE',
  );
  await testRedis(app).flushdb();
}

export async function clearRateLimits(app: INestApplication): Promise<void> {
  await testRedis(app).flushdb();
}
