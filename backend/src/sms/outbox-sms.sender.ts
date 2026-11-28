import { writeOutboxMessage } from '../outbox/outbox-writer.js';
import { SmsSender } from './sms-sender.js';

export class OutboxSmsSender extends SmsSender {
  constructor(private readonly directory: string) {
    super();
  }

  async send(to: string, message: string): Promise<void> {
    await writeOutboxMessage(this.directory, { channel: 'sms', to, text: message });
  }
}
