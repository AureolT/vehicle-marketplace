import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { Env } from '../config/env.schema.js';
import { BOOKING_EXPIRY_POLICY, BookingExpiryService } from './booking-expiry.service.js';

export const BOOKING_EXPIRY_QUEUE = 'booking-expirations';

interface ExpireJob {
  bookingId?: string;
}

// Chaque échéance (réponse, paiement) est programmée à l'heure exacte ; un balayage régulier rattrape
// celles qu'une file indisponible ou un redémarrage auraient fait manquer.
@Injectable()
export class BookingExpiryScheduler implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(BookingExpiryScheduler.name);
  private readonly redisUrl: string;
  private connections: Redis[] = [];
  private queue?: Queue<ExpireJob>;
  private worker?: Worker<ExpireJob>;

  constructor(
    private readonly expiries: BookingExpiryService,
    config: ConfigService<Env, true>,
  ) {
    this.redisUrl = config.get('REDIS_URL', { infer: true });
  }

  async onModuleInit(): Promise<void> {
    const queueConnection = new Redis(this.redisUrl, { maxRetriesPerRequest: null });
    const workerConnection = new Redis(this.redisUrl, { maxRetriesPerRequest: null });
    this.connections = [queueConnection, workerConnection];
    this.queue = new Queue(BOOKING_EXPIRY_QUEUE, { connection: queueConnection });
    this.worker = new Worker<ExpireJob>(
      BOOKING_EXPIRY_QUEUE,
      async (job) => {
        if (job.data.bookingId) await this.expiries.expire(job.data.bookingId);
        else await this.expiries.run();
      },
      { connection: workerConnection },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error(
        `Expiration ${job?.data.bookingId ?? '(balayage)'} en échec : ${error.message}`,
      ),
    );
    await this.queue.upsertJobScheduler(
      'sweep',
      { every: BOOKING_EXPIRY_POLICY.sweepEveryMinutes * 60_000 },
      { name: 'sweep', data: {}, opts: { removeOnComplete: 50, removeOnFail: 200 } },
    );
  }

  // Une file indisponible ne doit pas faire échouer la demande ou l'accord : le balayage prendra le relais.
  async schedule(bookingId: string, at: Date): Promise<void> {
    await this.queue!.add(
      'expire',
      { bookingId },
      {
        jobId: `booking-${bookingId}-${at.getTime()}`,
        delay: Math.max(0, at.getTime() - Date.now()),
        attempts: 5,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      },
    ).catch((error: Error) =>
      this.logger.error(`Expiration de ${bookingId} non programmée : ${error.message}`),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((connection) => connection.quit()));
  }
}
