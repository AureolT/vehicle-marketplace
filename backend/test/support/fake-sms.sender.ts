import { SmsSender } from '../../src/sms/sms-sender.js';

export class FakeSmsSender extends SmsSender {
  readonly sent: { to: string; message: string }[] = [];

  async send(to: string, message: string): Promise<void> {
    this.sent.push({ to, message });
  }

  lastCodeFor(phone: string): string {
    const message = this.sent.filter((sms) => sms.to === phone).at(-1)?.message;
    const code = message?.match(/\b(\d{6})\b/)?.[1];
    if (!code) throw new Error(`Aucun code envoyé à ${phone}`);
    return code;
  }

  clear(): void {
    this.sent.length = 0;
  }
}
