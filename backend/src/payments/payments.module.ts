import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AgenciesModule } from '../agencies/agencies.module.js';
import { ContractsModule } from '../contracts/contracts.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OtpModule } from '../otp/otp.module.js';
import type { Redis } from 'ioredis';
import type { Env } from '../config/env.schema.js';
import { REDIS } from '../redis/redis.constants.js';
import { DevCheckoutController } from './dev-checkout.controller.js';
import { DevelopmentPaymentProvider } from './development.provider.js';
import { FeexPayProvider } from './feexpay.provider.js';
import { PaymentJobs } from './payment-jobs.js';
import { PaymentProvider } from './payment-provider.js';
import { PaymentWebhooksController } from './payment-webhooks.controller.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { PayoutAccountsService } from './payout-accounts.service.js';
import { PayoutsController } from './payouts.controller.js';
import { PayoutsService } from './payouts.service.js';
import { RefundsController } from './refunds.controller.js';
import { RefundsService } from './refunds.service.js';
import { TransfersService } from './transfers.service.js';

@Module({
  imports: [AgenciesModule, ContractsModule, NotificationsModule, OtpModule],
  controllers: [
    PaymentsController,
    RefundsController,
    PayoutsController,
    PaymentWebhooksController,
    DevCheckoutController,
  ],
  providers: [
    PaymentJobs,
    PaymentsService,
    TransfersService,
    RefundsService,
    PayoutsService,
    PayoutAccountsService,
    {
      provide: PaymentProvider,
      inject: [ConfigService, REDIS],
      useFactory: (config: ConfigService<Env, true>, redis: Redis): PaymentProvider =>
        config.get('PAYMENT_PROVIDER', { infer: true }) === 'feexpay'
          ? new FeexPayProvider({
              apiUrl: config.get('FEEXPAY_API_URL', { infer: true }),
              apiKey: config.get('FEEXPAY_API_KEY', { infer: true })!,
              shopId: config.get('FEEXPAY_SHOP_ID', { infer: true })!,
              webhookSecret: config.get('FEEXPAY_WEBHOOK_SECRET', { infer: true })!,
            })
          : new DevelopmentPaymentProvider(
              redis,
              `${config.get('FRONTEND_URL', { infer: true })}/api/v1/payments/dev/checkout`,
            ),
    },
  ],
  exports: [PaymentProvider, PaymentJobs, PaymentsService, TransfersService, PayoutsService],
})
export class PaymentsModule {}
