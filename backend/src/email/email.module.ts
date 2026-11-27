import { Module } from '@nestjs/common';
import { ConsoleEmailSender } from './console-email.sender.js';
import { EmailSender } from './email-sender.js';

@Module({
  providers: [{ provide: EmailSender, useClass: ConsoleEmailSender }],
  exports: [EmailSender],
})
export class EmailModule {}
