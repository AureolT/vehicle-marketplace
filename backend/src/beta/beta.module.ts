import { Module } from '@nestjs/common';
import { AdminInvitationsController, BetaController } from './beta.controller.js';
import { BetaService } from './beta.service.js';

// Bêta fermée (CU-BETA-01) : codes d'invitation, admission des nouveaux comptes.
@Module({
  controllers: [BetaController, AdminInvitationsController],
  providers: [BetaService],
  exports: [BetaService],
})
export class BetaModule {}
