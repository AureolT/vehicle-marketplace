import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { BookingRemindersService } from './booking-reminders.service.js';

@Module({
  imports: [NotificationsModule, PaymentsModule],
  providers: [BookingRemindersService],
  exports: [BookingRemindersService],
})
export class RemindersModule {}
