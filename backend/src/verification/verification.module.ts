import { Module } from '@nestjs/common';
import { AgenciesModule } from '../agencies/agencies.module.js';
import { FilesModule } from '../files/files.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AgencyVerificationController } from './agency-verification.controller.js';
import { VerificationController } from './verification.controller.js';
import { VerificationService } from './verification.service.js';
import { VerificationReviewController } from './verification-review.controller.js';
import { VerificationReviewService } from './verification-review.service.js';

@Module({
  imports: [AgenciesModule, FilesModule, NotificationsModule],
  controllers: [VerificationController, AgencyVerificationController, VerificationReviewController],
  providers: [VerificationService, VerificationReviewService],
  exports: [VerificationService],
})
export class VerificationModule {}
