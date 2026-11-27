import type { INestApplication } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { REDIS } from '../../src/redis/redis.constants.js';

export async function resetState(app: INestApplication): Promise<void> {
  const prisma = app.get(PrismaService);
  const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
  if (db !== 'vehicle_marketplace_test') {
    throw new Error(`Réinitialisation refusée sur la base « ${db} »`);
  }
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE agency_invitations, agency_members, agencies, otp_challenges, audit_events, sessions, user_roles, users CASCADE',
  );
  const redis = app.get<Redis>(REDIS);
  if (redis.options.db !== 1) {
    throw new Error(`Réinitialisation refusée sur la base Redis ${redis.options.db}`);
  }
  await redis.flushdb();
}

export async function clearRateLimits(app: INestApplication): Promise<void> {
  const redis = app.get<Redis>(REDIS);
  if (redis.options.db !== 1) {
    throw new Error(`Réinitialisation refusée sur la base Redis ${redis.options.db}`);
  }
  await redis.flushdb();
}
