import { EmailSender, type EmailMessage } from '../../src/email/email-sender.js';

export class FakeEmailSender extends EmailSender {
  readonly sent: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }

  lastCodeFor(email: string): string {
    const text = this.sent.filter((message) => message.to === email).at(-1)?.text;
    const code = text?.match(/\b(\d{6})\b/)?.[1];
    if (!code) throw new Error(`Aucun code envoyé à ${email}`);
    return code;
  }

  clear(): void {
    this.sent.length = 0;
  }
}
