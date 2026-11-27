import { Injectable, Logger } from '@nestjs/common';
import { EmailSender, type EmailMessage, maskEmail } from './email-sender.js';

@Injectable()
export class ConsoleEmailSender extends EmailSender {
  private readonly logger = new Logger('E-mail');

  async send({ to, subject, text }: EmailMessage): Promise<void> {
    this.logger.log(`→ ${maskEmail(to)} : ${subject} — ${text}`);
  }
}
