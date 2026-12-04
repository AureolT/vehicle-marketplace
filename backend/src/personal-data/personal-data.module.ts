import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { ContractsModule } from '../contracts/contracts.module.js';
import { FilesModule } from '../files/files.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OtpModule } from '../otp/otp.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { DataExportBuilder } from './data-export.builder.js';
import { DataExportService } from './data-export.service.js';
import { AdminPersonalDataController, PersonalDataController } from './personal-data.controller.js';
import { RetentionService } from './retention.service.js';

// Données personnelles (CU-DON-01) : copie, suppression du compte et purges de conservation.
@Module({
  imports: [
    AuthModule,
    BookingsModule,
    ContractsModule,
    FilesModule,
    NotificationsModule,
    OtpModule,
    PaymentsModule,
  ],
  controllers: [PersonalDataController, AdminPersonalDataController],
  providers: [DataExportBuilder, DataExportService, AccountDeletionService, RetentionService],
  exports: [AccountDeletionService, DataExportService, RetentionService],
})
export class PersonalDataModule {}
