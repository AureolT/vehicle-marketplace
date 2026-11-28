import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { ConsoleSmsSender } from './console-sms.sender.js';
import { OutboxSmsSender } from './outbox-sms.sender.js';
import { SmsSender } from './sms-sender.js';

@Module({
  providers: [
    {
      provide: SmsSender,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        config.get('SMS_PROVIDER', { infer: true }) === 'outbox'
          ? new OutboxSmsSender(config.get('OUTBOX_DIR', { infer: true }) as string)
          : new ConsoleSmsSender(),
    },
  ],
  exports: [SmsSender],
})
export class SmsModule {}
