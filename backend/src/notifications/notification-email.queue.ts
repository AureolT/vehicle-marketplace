import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import type { Env } from '../config/env.schema.js';
import { EmailSender } from '../email/email-sender.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { familyInfo, familyOf, isOptionalFamily } from './email-families.js';
import { renderNotificationEmail } from './email-template.js';
import { UnsubscribeTokens } from './unsubscribe-token.js';

export const NOTIFICATION_EMAIL_QUEUE = 'notification-emails';

export const NOTIFICATION_EMAIL_POLICY = {
  attempts: 6,
  firstRetryDelayMs: 30_000,
} as const;

interface NotificationEmailJob {
  notificationId: string;
}

// L'e-mail part depuis une file : une panne du fournisseur ne bloque ni n'annule la décision qui l'a
// déclenché, et l'envoi est retenté (30 s, 1 min, 2 min…). L'identifiant de tâche dérivé de la
// notification garantit un seul e-mail par notification.
@Injectable()
export class NotificationEmailQueue implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(NotificationEmailQueue.name);
  private readonly redisUrl: string;
  private connections: Redis[] = [];
  private readonly frontendUrl: string;
  private queue?: Queue<NotificationEmailJob>;
  private worker?: Worker<NotificationEmailJob>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailSender,
    private readonly tokens: UnsubscribeTokens,
    config: ConfigService<Env, true>,
  ) {
    this.redisUrl = config.get('REDIS_URL', { infer: true });
    this.frontendUrl = config.get('FRONTEND_URL', { infer: true });
  }

  onModuleInit(): void {
    // BullMQ exige des connexions sans limite de tentatives par commande ; la file et le travailleur
    // ont chacun la leur (le travailleur reste en écoute bloquante).
    const queueConnection = new Redis(this.redisUrl, { maxRetriesPerRequest: null });
    const workerConnection = new Redis(this.redisUrl, { maxRetriesPerRequest: null });
    this.connections = [queueConnection, workerConnection];
    this.queue = new Queue(NOTIFICATION_EMAIL_QUEUE, { connection: queueConnection });
    this.worker = new Worker(NOTIFICATION_EMAIL_QUEUE, (job) => this.deliver(job.data), {
      connection: workerConnection,
    });
    this.worker.on('failed', (job, error) =>
      this.logger.warn(
        `E-mail de notification ${job?.data.notificationId} en échec : ${error.message}`,
      ),
    );
  }

  async enqueue(notificationId: string): Promise<void> {
    await this.queue!.add(
      'send',
      { notificationId },
      {
        jobId: `notification-${notificationId}`,
        attempts: NOTIFICATION_EMAIL_POLICY.attempts,
        backoff: { type: 'exponential', delay: NOTIFICATION_EMAIL_POLICY.firstRetryDelayMs },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      },
    );
  }

  // Mis en forme au moment de l'envoi : un choix d'e-mail fait entre-temps est respecté. Une famille
  // coupée n'envoie rien ; la notification reste dans l'application.
  async deliver({ notificationId }: NotificationEmailJob): Promise<void> {
    const notification = await this.prisma.notification.findUnique({
      where: { id: notificationId },
      include: {
        user: {
          select: { email: true, firstName: true, emailOptOuts: { select: { family: true } } },
        },
      },
    });
    if (!notification) return;
    const family = familyOf(notification.type);
    const optional = isOptionalFamily(family);
    if (optional && notification.user.emailOptOuts.some((optOut) => optOut.family === family)) {
      return;
    }
    const unsubscribeUrl = optional
      ? `${this.frontendUrl}/desinscription?jeton=${this.tokens.sign(notification.userId, family)}`
      : null;
    const content = renderNotificationEmail({
      firstName: notification.user.firstName,
      title: notification.title,
      body: notification.body,
      url: notification.link ? `${this.frontendUrl}${notification.link}` : null,
      unsubscribe: unsubscribeUrl
        ? {
            label: `Ne plus recevoir les e-mails « ${familyInfo(family).label.toLowerCase()} »`,
            url: unsubscribeUrl,
          }
        : null,
    });
    await this.email.send({
      to: notification.user.email,
      ...content,
      ...(unsubscribeUrl ? { headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>` } } : {}),
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await Promise.all(this.connections.map((connection) => connection.quit()));
  }
}
