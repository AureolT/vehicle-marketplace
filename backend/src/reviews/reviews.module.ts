import { Module } from '@nestjs/common';
import { AgenciesModule } from '../agencies/agencies.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ReviewPagesController } from './review-pages.controller.js';
import { ReviewQueriesService } from './review-queries.service.js';
import { ReviewReportsService } from './review-reports.service.js';
import { ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

@Module({
  imports: [AgenciesModule, NotificationsModule, PaymentsModule],
  controllers: [ReviewsController, ReviewPagesController],
  providers: [ReviewsService, ReviewQueriesService, ReviewReportsService],
  exports: [ReviewsService, ReviewQueriesService],
})
export class ReviewsModule {}
