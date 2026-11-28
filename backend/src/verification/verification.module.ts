import { Module } from '@nestjs/common';
import { AgenciesModule } from '../agencies/agencies.module.js';
import { AgencyVerificationController } from './agency-verification.controller.js';
import { VerificationController } from './verification.controller.js';
import { VerificationService } from './verification.service.js';

@Module({
  imports: [AgenciesModule],
  controllers: [VerificationController, AgencyVerificationController],
  providers: [VerificationService],
  exports: [VerificationService],
})
export class VerificationModule {}
