import { writeOutboxMessage } from '../outbox/outbox-writer.js';
import { EmailSender, type EmailMessage } from './email-sender.js';

export class OutboxEmailSender extends EmailSender {
  constructor(private readonly directory: string) {
    super();
  }

  async send({ to, subject, text }: EmailMessage): Promise<void> {
    await writeOutboxMessage(this.directory, { channel: 'email', to, subject, text });
  }
}
