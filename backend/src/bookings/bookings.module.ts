import { Module } from '@nestjs/common';
import { AgenciesModule } from '../agencies/agencies.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { VehiclesModule } from '../vehicles/vehicles.module.js';
import { VerificationModule } from '../verification/verification.module.js';
import { BookingCancellationService } from './booking-cancellation.service.js';
import { BookingExpiryScheduler } from './booking-expiry.scheduler.js';
import { BookingExpiryService } from './booking-expiry.service.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';
import { ReceivedBookingsController } from './received-bookings.controller.js';
import { ReceivedBookingsService } from './received-bookings.service.js';

@Module({
  imports: [AgenciesModule, NotificationsModule, VehiclesModule, VerificationModule],
  controllers: [BookingsController, ReceivedBookingsController],
  providers: [
    BookingsService,
    ReceivedBookingsService,
    BookingCancellationService,
    BookingExpiryService,
    BookingExpiryScheduler,
  ],
})
export class BookingsModule {}
