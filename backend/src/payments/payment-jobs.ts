import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type JobsOptions, Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { Env } from '../config/env.schema.js';
import { reportError } from '../observability/error-tracking.js';

export const PAYMENT_QUEUE = 'payments';

export const PAYMENT_JOBS_POLICY = {
  sweepEveryMinutes: 2,
  // Purges de conservation : chaque nuit à 3 h 30, heure du Bénin.
  retentionCron: '30 3 * * *',
  // Files du tableau de bord en retard : vérifiées chaque heure (alerte de l'opératrice).
  operatorAlertsCron: '10 * * * *',
  timeZone: 'Africa/Porto-Novo',
  attempts: 5,
  firstRetryDelayMs: 30_000,
} as const;

// Travaux de la file des paiements. `provider-event` vient du webhook de l'agrégateur ; `sweep`
// rattrape régulièrement ce qu'une file indisponible ou un redémarrage auraient fait manquer.
export interface PaymentJobData {
  'payment-check': { paymentId: string };
  'transfer-send': { transferId: string };
  'transfer-check': { transferId: string };
  'provider-event': { kind: 'payment' | 'transfer'; reference: string };
  // Fin du délai de grâce d'un paiement lancé juste avant l'échéance (traité par les réservations).
  'booking-expire': { bookingId: string };
  // Délais de l'état des lieux de retour (traités par les états des lieux).
  'inspection-deadline': { bookingId: string };
  // Rappel et publication des avis (traités par les avis).
  'review-deadline': { bookingId: string };
  // Copie des données d'un compte et purges des durées de conservation (CU-DON-01).
  'data-export': { exportId: string };
  retention: Record<string, never>;
  // Alerte de l'opératrice quand une file du tableau de bord est en retard.
  'operator-alerts': Record<string, never>;
  sweep: Record<string, never>;
}

export type PaymentJobName = keyof PaymentJobData;

type Handler<N extends PaymentJobName> = (data: PaymentJobData[N]) => Promise<void>;

@Injectable()
export class PaymentJobs implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(PaymentJobs.name);
  private readonly redisUrl: string;
  private connections: Redis[] = [];
  private queue?: Queue;
  private worker?: Worker;
  private readonly handlers = new Map<PaymentJobName, Handler<PaymentJobName>[]>();

  constructor(config: ConfigService<Env, true>) {
    this.redisUrl = config.get('REDIS_URL', { infer: true });
  }

  // Chaque module (paiements, virements) déclare ce qu'il fait d'un travail.
  handle<N extends PaymentJobName>(name: N, handler: Handler<N>): void {
    this.handlers.set(name, [
      ...(this.handlers.get(name) ?? []),
      handler as Handler<PaymentJobName>,
    ]);
  }

  async run<N extends PaymentJobName>(name: N, data: PaymentJobData[N]): Promise<void> {
    for (const handler of this.handlers.get(name) ?? []) await handler(data);
  }

  async onModuleInit(): Promise<void> {
    const queueConnection = new Redis(this.redisUrl, { maxRetriesPerRequest: null });
    const workerConnection = new Redis(this.redisUrl, { maxRetriesPerRequest: null });
    this.connections = [queueConnection, workerConnection];
    this.queue = new Queue(PAYMENT_QUEUE, { connection: queueConnection });
    this.worker = new Worker(
      PAYMENT_QUEUE,
      (job) => this.run(job.name as PaymentJobName, job.data as never),
      { connection: workerConnection },
    );
    this.worker.on('failed', (job, error) => {
      this.logger.error(
        `Travail ${job?.name} ${JSON.stringify(job?.data)} en échec : ${error.message}`,
      );
      // Remonté au suivi des erreurs à la dernière tentative seulement : les essais suivants corrigent
      // souvent une panne passagère.
      if (!job || job.attemptsMade >= (job.opts.attempts ?? 1)) {
        reportError(error, { source: 'job', job: job?.name ?? 'inconnu' });
      }
    });
    await this.queue.upsertJobScheduler(
      'sweep',
      { every: PAYMENT_JOBS_POLICY.sweepEveryMinutes * 60_000 },
      { name: 'sweep', data: {}, opts: { removeOnComplete: 50, removeOnFail: 200 } },
    );
    await this.queue.upsertJobScheduler(
      'retention',
      { pattern: PAYMENT_JOBS_POLICY.retentionCron, tz: PAYMENT_JOBS_POLICY.timeZone },
      { name: 'retention', data: {}, opts: { removeOnComplete: 30, removeOnFail: 100 } },
    );
    await this.queue.upsertJobScheduler(
      'operator-alerts',
      { pattern: PAYMENT_JOBS_POLICY.operatorAlertsCron, tz: PAYMENT_JOBS_POLICY.timeZone },
      { name: 'operator-alerts', data: {}, opts: { removeOnComplete: 48, removeOnFail: 100 } },
    );
  }

  // Une file indisponible ne doit pas faire échouer l'action : le balayage prendra le relais.
  async add<N extends PaymentJobName>(
    name: N,
    data: PaymentJobData[N],
    options: { delayMs?: number; jobId?: string } = {},
  ): Promise<void> {
    const opts: JobsOptions = {
      delay: Math.max(0, options.delayMs ?? 0),
      jobId: options.jobId,
      attempts: PAYMENT_JOBS_POLICY.attempts,
      backoff: { type: 'exponential', delay: PAYMENT_JOBS_POLICY.firstRetryDelayMs },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    };
    await this.queue!.add(name, data, opts).catch((error: Error) =>
      this.logger.error(`Travail ${name} non programmé : ${error.message}`),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((connection) => connection.quit()));
  }
}
