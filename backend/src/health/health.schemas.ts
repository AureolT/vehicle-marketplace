import { z } from 'zod';

const indicatorsSchema = z
  .record(z.string(), z.object({ status: z.enum(['up', 'down']) }))
  .meta({ id: 'HealthIndicators', description: 'Statut de chaque dépendance, indexé par son nom' });

const healthCheckResultSchema = (status: 'ok' | 'error', example: Record<string, unknown>) =>
  z
    .object({
      status: z.literal(status),
      info: indicatorsSchema,
      error: indicatorsSchema,
      details: indicatorsSchema,
    })
    .meta({ example });

export const healthOkSchema = healthCheckResultSchema('ok', {
  status: 'ok',
  info: { database: { status: 'up' }, redis: { status: 'up' } },
  error: {},
  details: { database: { status: 'up' }, redis: { status: 'up' } },
}).meta({ id: 'HealthOk' });

export const healthErrorSchema = healthCheckResultSchema('error', {
  status: 'error',
  info: { redis: { status: 'up' } },
  error: { database: { status: 'down' } },
  details: { database: { status: 'down' }, redis: { status: 'up' } },
}).meta({ id: 'HealthError' });
