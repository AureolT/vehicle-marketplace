import { Module } from '@nestjs/common';
import { SmsModule } from '../sms/sms.module.js';
import { AgenciesController } from './agencies.controller.js';
import { AgenciesService } from './agencies.service.js';
import { AgencyAccess } from './agency-access.service.js';
import { AgencyInvitationsController } from './agency-invitations.controller.js';
import { AgencyInvitationsService } from './agency-invitations.service.js';

@Module({
  imports: [SmsModule],
  controllers: [AgenciesController, AgencyInvitationsController],
  providers: [AgenciesService, AgencyInvitationsService, AgencyAccess],
  exports: [AgencyAccess],
})
export class AgenciesModule {}
