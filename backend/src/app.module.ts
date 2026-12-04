import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { AdminModule } from './admin/admin.module.js';
import { AgenciesModule } from './agencies/agencies.module.js';
import { CitiesModule } from './cities/cities.module.js';
import { FilesModule } from './files/files.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { VehiclesModule } from './vehicles/vehicles.module.js';
import { VerificationModule } from './verification/verification.module.js';
import { AuditModule } from './audit/audit.module.js';
import { HttpExceptionFilter } from './common/http/http-exception.filter.js';
import { validateEnv } from './config/env.schema.js';
import { ErrorTrackingShutdown } from './observability/error-tracking.js';
import { HealthModule } from './health/health.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { ContractsModule } from './contracts/contracts.module.js';
import { DisputesModule } from './disputes/disputes.module.js';
import { InspectionsModule } from './inspections/inspections.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { PersonalDataModule } from './personal-data/personal-data.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RedisModule } from './redis/redis.module.js';
import { ProfilesModule } from './profiles/profiles.module.js';
import { RemindersModule } from './reminders/reminders.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // Vitest définit NODE_ENV=test : les tests visent la base de test.
      envFilePath: process.env.NODE_ENV === 'test' ? ['.env.test'] : ['.env'],
      validate: validateEnv,
    }),
    PrismaModule,
    RedisModule,
    AuditModule,
    AuthModule,
    UsersModule,
    AdminModule,
    AgenciesModule,
    CitiesModule,
    FilesModule,
    NotificationsModule,
    VehiclesModule,
    BookingsModule,
    PaymentsModule,
    PersonalDataModule,
    ContractsModule,
    InspectionsModule,
    DisputesModule,
    ReviewsModule,
    ProfilesModule,
    RemindersModule,
    VerificationModule,
    HealthModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: HttpExceptionFilter }, ErrorTrackingShutdown],
})
export class AppModule {}
