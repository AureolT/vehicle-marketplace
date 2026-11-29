import { Module } from '@nestjs/common';
import { AgenciesModule } from '../agencies/agencies.module.js';
import { FilesModule } from '../files/files.module.js';
import { VehicleAccess } from './vehicle-access.service.js';
import { VehiclePhotosController } from './vehicle-photos.controller.js';
import { VehiclePhotosService } from './vehicle-photos.service.js';

@Module({
  imports: [AgenciesModule, FilesModule],
  controllers: [VehiclePhotosController],
  providers: [VehicleAccess, VehiclePhotosService],
  exports: [VehicleAccess, VehiclePhotosService],
})
export class VehiclesModule {}
