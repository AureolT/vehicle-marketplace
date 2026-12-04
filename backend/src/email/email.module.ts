import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { BrevoEmailSender } from './brevo-email.sender.js';
import { ConsoleEmailSender } from './console-email.sender.js';
import { EmailSender } from './email-sender.js';
import { OutboxEmailSender } from './outbox-email.sender.js';

export function createEmailSender(config: ConfigService<Env, true>): EmailSender {
  switch (config.get('EMAIL_PROVIDER', { infer: true })) {
    case 'brevo':
      // Clés présentes : vérifiées au démarrage (env.schema.ts).
      return new BrevoEmailSender({
        apiKey: config.get('BREVO_API_KEY', { infer: true }) as string,
        fromAddress: config.get('EMAIL_FROM_ADDRESS', { infer: true }) as string,
        fromName: config.get('EMAIL_FROM_NAME', { infer: true }),
        replyTo: config.get('EMAIL_REPLY_TO', { infer: true }),
      });
    case 'outbox':
      return new OutboxEmailSender(config.get('OUTBOX_DIR', { infer: true }) as string);
    default:
      return new ConsoleEmailSender();
  }
}

@Module({
  providers: [{ provide: EmailSender, inject: [ConfigService], useFactory: createEmailSender }],
  exports: [EmailSender],
})
export class EmailModule {}
