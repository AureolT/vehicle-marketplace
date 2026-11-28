import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { ConsoleEmailSender } from './console-email.sender.js';
import { EmailSender } from './email-sender.js';
import { OutboxEmailSender } from './outbox-email.sender.js';

@Module({
  providers: [
    {
      provide: EmailSender,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        config.get('EMAIL_PROVIDER', { infer: true }) === 'outbox'
          ? new OutboxEmailSender(config.get('OUTBOX_DIR', { infer: true }) as string)
          : new ConsoleEmailSender(),
    },
  ],
  exports: [EmailSender],
})
export class EmailModule {}
