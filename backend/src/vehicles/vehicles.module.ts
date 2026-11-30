import { Module } from '@nestjs/common';
import { AgenciesModule } from '../agencies/agencies.module.js';
import { CitiesModule } from '../cities/cities.module.js';
import { FilesModule } from '../files/files.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { VerificationModule } from '../verification/verification.module.js';
import { ListingsController } from './listings.controller.js';
import { ListingsService } from './listings.service.js';
import { VehicleAccess } from './vehicle-access.service.js';
import { VehicleCalendarController } from './vehicle-calendar.controller.js';
import { VehicleCalendarService } from './vehicle-calendar.service.js';
import { VehicleExpiryScheduler } from './vehicle-expiry.scheduler.js';
import { VehicleExpiryService } from './vehicle-expiry.service.js';
import { VehiclePhotosController } from './vehicle-photos.controller.js';
import { VehiclePhotosService } from './vehicle-photos.service.js';
import { VehiclesController } from './vehicles.controller.js';
import { VehiclesService } from './vehicles.service.js';

@Module({
  imports: [AgenciesModule, CitiesModule, FilesModule, NotificationsModule, VerificationModule],
  controllers: [
    VehiclesController,
    VehiclePhotosController,
    VehicleCalendarController,
    ListingsController,
  ],
  providers: [
    ListingsService,
    VehicleAccess,
    VehicleCalendarService,
    VehiclePhotosService,
    VehiclesService,
    VehicleExpiryService,
    VehicleExpiryScheduler,
  ],
  exports: [ListingsService, VehicleAccess, VehiclePhotosService],
})
export class VehiclesModule {}
