import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { SmsModule } from '../sms/sms.module.js';
import { OtpService } from './otp.service.js';

@Module({
  imports: [SmsModule, EmailModule],
  providers: [OtpService],
  exports: [OtpService],
})
export class OtpModule {}
