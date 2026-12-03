import { Module } from '@nestjs/common';
import { AgenciesModule } from '../agencies/agencies.module.js';
import { FilesModule } from '../files/files.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { DisputeDecisionsService } from './dispute-decisions.service.js';
import { AdminDisputesController, DisputesController } from './disputes.controller.js';
import { DisputesService } from './disputes.service.js';

@Module({
  imports: [AgenciesModule, FilesModule, NotificationsModule, PaymentsModule],
  controllers: [DisputesController, AdminDisputesController],
  providers: [DisputesService, DisputeDecisionsService],
  exports: [DisputesService],
})
export class DisputesModule {}
