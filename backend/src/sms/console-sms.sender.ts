import { Injectable, Logger } from '@nestjs/common';
import { maskPhone, SmsSender } from './sms-sender.js';

@Injectable()
export class ConsoleSmsSender extends SmsSender {
  private readonly logger = new Logger('SMS');

  async send(to: string, message: string): Promise<void> {
    this.logger.log(`→ ${maskPhone(to)} : ${message}`);
  }
}
