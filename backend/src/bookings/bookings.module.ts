import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { VehiclesModule } from '../vehicles/vehicles.module.js';
import { VerificationModule } from '../verification/verification.module.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';

@Module({
  imports: [NotificationsModule, VehiclesModule, VerificationModule],
  controllers: [BookingsController],
  providers: [BookingsService],
})
export class BookingsModule {}
