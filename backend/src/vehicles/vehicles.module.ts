import { Module } from '@nestjs/common';
import { AgenciesModule } from '../agencies/agencies.module.js';
import { FilesModule } from '../files/files.module.js';
import { VerificationModule } from '../verification/verification.module.js';
import { VehicleAccess } from './vehicle-access.service.js';
import { VehiclePhotosController } from './vehicle-photos.controller.js';
import { VehiclePhotosService } from './vehicle-photos.service.js';
import { VehiclesController } from './vehicles.controller.js';
import { VehiclesService } from './vehicles.service.js';

@Module({
  imports: [AgenciesModule, FilesModule, VerificationModule],
  controllers: [VehiclesController, VehiclePhotosController],
  providers: [VehicleAccess, VehiclePhotosService, VehiclesService],
  exports: [VehicleAccess, VehiclePhotosService],
})
export class VehiclesModule {}
