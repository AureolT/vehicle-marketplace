import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { FileStorage } from './file-storage.js';
import { FilesController } from './files.controller.js';
import { FilesService } from './files.service.js';
import { MemoryFileStorage } from './memory-file-storage.js';
import { S3FileStorage } from './s3-file-storage.js';

@Module({
  controllers: [FilesController],
  providers: [
    FilesService,
    {
      provide: FileStorage,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        config.get('STORAGE_PROVIDER', { infer: true }) === 'memory'
          ? new MemoryFileStorage()
          : new S3FileStorage({
              endpoint: config.get('S3_ENDPOINT', { infer: true }),
              region: config.get('S3_REGION', { infer: true }),
              bucket: config.get('S3_BUCKET', { infer: true }) as string,
              accessKeyId: config.get('S3_ACCESS_KEY_ID', { infer: true }) as string,
              secretAccessKey: config.get('S3_SECRET_ACCESS_KEY', { infer: true }) as string,
              forcePathStyle: config.get('S3_FORCE_PATH_STYLE', { infer: true }),
            }),
    },
  ],
  exports: [FilesService, FileStorage],
})
export class FilesModule {}
