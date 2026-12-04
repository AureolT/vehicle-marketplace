import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BetaModule } from '../beta/beta.module.js';
import { OtpModule } from '../otp/otp.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { GoogleAuthController } from './google/google-auth.controller.js';
import { GoogleAuthService } from './google/google-auth.service.js';
import { GoogleIdentityProvider } from './google/google-identity.provider.js';
import { OpenIdGoogleProvider } from './google/openid-google.provider.js';
import { PasswordService } from './password.service.js';
import { SessionGuard } from './session.guard.js';
import { SessionService } from './session.service.js';

@Module({
  imports: [OtpModule, BetaModule],
  controllers: [AuthController, GoogleAuthController],
  providers: [
    AuthService,
    PasswordService,
    SessionService,
    GoogleAuthService,
    { provide: GoogleIdentityProvider, useClass: OpenIdGoogleProvider },
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
  exports: [SessionService, PasswordService],
})
export class AuthModule {}
