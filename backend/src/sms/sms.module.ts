import { Module } from '@nestjs/common';
import { ConsoleSmsSender } from './console-sms.sender.js';
import { SmsSender } from './sms-sender.js';

@Module({
  providers: [{ provide: SmsSender, useClass: ConsoleSmsSender }],
  exports: [SmsSender],
})
export class SmsModule {}
