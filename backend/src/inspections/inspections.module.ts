import { Module } from '@nestjs/common';
import { AgenciesModule } from '../agencies/agencies.module.js';
import { DisputesModule } from '../disputes/disputes.module.js';
import { FilesModule } from '../files/files.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OtpModule } from '../otp/otp.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { InspectionDeadlinesService } from './inspection-deadlines.service.js';
import { InspectionsController } from './inspections.controller.js';
import { InspectionsService } from './inspections.service.js';
import { ReturnSettlementService } from './return-settlement.service.js';

@Module({
  imports: [
    AgenciesModule,
    DisputesModule,
    FilesModule,
    NotificationsModule,
    OtpModule,
    PaymentsModule,
    ReviewsModule,
  ],
  controllers: [InspectionsController],
  providers: [InspectionsService, ReturnSettlementService, InspectionDeadlinesService],
})
export class InspectionsModule {}
