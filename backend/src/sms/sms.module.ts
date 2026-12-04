import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { BulkGateSmsSender } from './bulkgate-sms.sender.js';
import { ConsoleSmsSender } from './console-sms.sender.js';
import { OutboxSmsSender } from './outbox-sms.sender.js';
import { SmsSender } from './sms-sender.js';

export function createSmsSender(config: ConfigService<Env, true>): SmsSender {
  switch (config.get('SMS_PROVIDER', { infer: true })) {
    case 'bulkgate':
      // Clés présentes : vérifiées au démarrage (env.schema.ts).
      return new BulkGateSmsSender({
        applicationId: config.get('BULKGATE_APPLICATION_ID', { infer: true }) as string,
        applicationToken: config.get('BULKGATE_APPLICATION_TOKEN', { infer: true }) as string,
        senderId: config.get('SMS_SENDER_ID', { infer: true }),
      });
    case 'outbox':
      return new OutboxSmsSender(config.get('OUTBOX_DIR', { infer: true }) as string);
    default:
      return new ConsoleSmsSender();
  }
}

@Module({
  providers: [{ provide: SmsSender, inject: [ConfigService], useFactory: createSmsSender }],
  exports: [SmsSender],
})
export class SmsModule {}
