import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { NotificationEmailQueue } from './notification-email.queue.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [EmailModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationEmailQueue],
  exports: [NotificationsService],
})
export class NotificationsModule {}
