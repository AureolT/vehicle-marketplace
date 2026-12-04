import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Redis } from 'ioredis';
import type { Env } from '../config/env.schema.js';
import { EmailSender } from '../email/email-sender.js';
import { PaymentJobs } from '../payments/payment-jobs.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { REDIS } from '../redis/redis.constants.js';
import { AdminDashboardService } from './admin-dashboard.service.js';
import { lateQueues, OPERATOR_ALERT_POLICY, operatorAlertEmail } from './operator-alerts.js';

const LAST_ALERT_KEY = 'alerts:operator:last';

export interface OperatorAlertReport {
  late: string[];
  sent: number;
}

// Alerte de l'opératrice (tâche 10.7) : chaque heure, les files du tableau de bord en retard sont
// envoyées par e-mail aux comptes ADMIN actifs. Même liste qu'à la dernière alerte : rien n'est renvoyé
// avant 24 h.
@Injectable()
export class OperatorAlertsService implements OnModuleInit {
  private readonly logger = new Logger(OperatorAlertsService.name);
  private readonly dashboardUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboards: AdminDashboardService,
    private readonly email: EmailSender,
    private readonly jobs: PaymentJobs,
    @Inject(REDIS) private readonly redis: Redis,
    config: ConfigService<Env, true>,
  ) {
    const frontendUrl = config.get('FRONTEND_URL', { infer: true }).replace(/\/$/, '');
    this.dashboardUrl = `${frontendUrl}/compte/administration`;
  }

  onModuleInit(): void {
    this.jobs.handle('operator-alerts', async () => {
      await this.check();
    });
  }

  async check(now = new Date()): Promise<OperatorAlertReport> {
    const late = lateQueues(await this.dashboards.dashboard(now), now);
    const keys = late.map((queue) => queue.key);
    if (late.length === 0) {
      await this.redis.del(LAST_ALERT_KEY);
      return { late: keys, sent: 0 };
    }
    const signature = keys.join(',');
    if ((await this.redis.get(LAST_ALERT_KEY)) === signature) return { late: keys, sent: 0 };

    const admins = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        emailVerifiedAt: { not: null },
        roles: { some: { role: 'ADMIN' } },
      },
      select: { email: true },
    });
    const message = operatorAlertEmail(late, this.dashboardUrl);
    let sent = 0;
    for (const { email } of admins) {
      try {
        await this.email.send({ to: email, ...message });
        sent += 1;
      } catch (error) {
        this.logger.error(`Alerte de l'opératrice non envoyée : ${(error as Error).message}`);
      }
    }
    if (sent > 0) {
      await this.redis.set(
        LAST_ALERT_KEY,
        signature,
        'EX',
        OPERATOR_ALERT_POLICY.repeatAfterHours * 3600,
      );
    }
    this.logger.warn(`Files en retard : ${signature} ; alerte envoyée à ${sent} compte(s)`);
    return { late: keys, sent };
  }
}
