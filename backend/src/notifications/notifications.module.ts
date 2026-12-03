import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { EmailModule } from '../email/email.module.js';
import { EmailPreferencesController } from './email-preferences.controller.js';
import { EmailPreferencesService } from './email-preferences.service.js';
import { NotificationEmailQueue } from './notification-email.queue.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { UnsubscribeTokens } from './unsubscribe-token.js';

@Module({
  imports: [EmailModule],
  controllers: [NotificationsController, EmailPreferencesController],
  providers: [
    NotificationsService,
    NotificationEmailQueue,
    EmailPreferencesService,
    {
      provide: UnsubscribeTokens,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new UnsubscribeTokens(config.get('OTP_SECRET', { infer: true })),
    },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
