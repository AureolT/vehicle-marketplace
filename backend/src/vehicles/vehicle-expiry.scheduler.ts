import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { Env } from '../config/env.schema.js';
import { VehicleExpiryService } from './vehicle-expiry.service.js';

export const VEHICLE_EXPIRY_QUEUE = 'vehicle-expiries';
export const VEHICLE_EXPIRY_SCHEDULE = { pattern: '0 6 * * *', tz: 'Africa/Porto-Novo' } as const;

// Contrôle quotidien des échéances, à 6 h (heure du Bénin). BullMQ garantit une seule exécution par
// échéance, même avec plusieurs instances de l'API.
@Injectable()
export class VehicleExpiryScheduler implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(VehicleExpiryScheduler.name);
  private readonly redisUrl: string;
  private connections: Redis[] = [];
  private queue?: Queue;
  private worker?: Worker;

  constructor(
    private readonly expiries: VehicleExpiryService,
    config: ConfigService<Env, true>,
  ) {
    this.redisUrl = config.get('REDIS_URL', { infer: true });
  }

  async onModuleInit(): Promise<void> {
    const queueConnection = new Redis(this.redisUrl, { maxRetriesPerRequest: null });
    const workerConnection = new Redis(this.redisUrl, { maxRetriesPerRequest: null });
    this.connections = [queueConnection, workerConnection];
    this.queue = new Queue(VEHICLE_EXPIRY_QUEUE, { connection: queueConnection });
    this.worker = new Worker(VEHICLE_EXPIRY_QUEUE, () => this.expiries.run(), {
      connection: workerConnection,
    });
    this.worker.on('failed', (_job, error) =>
      this.logger.error(`Contrôle des échéances en échec : ${error.message}`),
    );
    await this.queue.upsertJobScheduler('daily-check', VEHICLE_EXPIRY_SCHEDULE, {
      name: 'check',
      opts: { attempts: 3, backoff: { type: 'exponential', delay: 60_000 }, removeOnComplete: 30 },
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((connection) => connection.quit()));
  }
}
