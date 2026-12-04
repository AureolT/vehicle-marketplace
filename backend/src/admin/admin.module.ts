import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { EmailModule } from '../email/email.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { AdminCatalogController } from './admin-catalog.controller.js';
import { AdminCatalogService } from './admin-catalog.service.js';
import { AdminDashboardService } from './admin-dashboard.service.js';
import { AdminMoneyController } from './admin-money.controller.js';
import { AdminMoneyService } from './admin-money.service.js';
import { AdminReviewsController } from './admin-reviews.controller.js';
import { AdminReviewsService } from './admin-reviews.service.js';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminUsersService } from './admin-users.service.js';
import { AdminVehiclesController } from './admin-vehicles.controller.js';
import { AdminVehiclesService } from './admin-vehicles.service.js';
import { OperatorAlertsService } from './operator-alerts.service.js';

@Module({
  imports: [AuthModule, BookingsModule, EmailModule, NotificationsModule, PaymentsModule],
  controllers: [
    AdminUsersController,
    AdminVehiclesController,
    AdminReviewsController,
    AdminMoneyController,
    AdminCatalogController,
  ],
  providers: [
    AdminUsersService,
    AdminVehiclesService,
    AdminReviewsService,
    AdminMoneyService,
    AdminCatalogService,
    AdminDashboardService,
    OperatorAlertsService,
  ],
})
export class AdminModule {}
