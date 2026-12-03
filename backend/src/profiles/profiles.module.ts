import { Module } from '@nestjs/common';
import { ReviewsModule } from '../reviews/reviews.module.js';
import { VehiclesModule } from '../vehicles/vehicles.module.js';
import { VerificationModule } from '../verification/verification.module.js';
import { ProfilesController } from './profiles.controller.js';
import { ProfilesService } from './profiles.service.js';

@Module({
  imports: [ReviewsModule, VehiclesModule, VerificationModule],
  controllers: [ProfilesController],
  providers: [ProfilesService],
})
export class ProfilesModule {}
