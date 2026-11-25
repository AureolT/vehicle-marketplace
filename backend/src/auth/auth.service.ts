import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { OTP_POLICY, OtpService } from '../otp/otp.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import { LOGIN_POLICY } from './auth.constants.js';
import type { LoginInput, PasswordResetInput, SignupInput } from './auth.schemas.js';
import { PasswordService } from './password.service.js';
import {
  type AuthenticatedUser,
  type RequestContext,
  SessionService,
  toAuthenticatedUser,
} from './session.service.js';

export const CODE_SENT_MESSAGE =
  'Si ce numéro peut recevoir un code, un SMS vient de lui être envoyé.';
const INVALID_CREDENTIALS = 'Numéro ou mot de passe incorrect.';
const ACCOUNT_EXISTS_SMS =
  'Dohoun : un compte existe déjà avec ce numéro. Connectez-vous ou utilisez « Mot de passe oublié ».';

const profileSelect = {
  id: true,
  phone: true,
  email: true,
  firstName: true,
  lastName: true,
  createdAt: true,
  roles: { select: { role: true } },
} as const;

export interface AuthResult {
  user: AuthenticatedUser;
  session: { token: string; expiresAt: Date };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly rateLimiter: RateLimiter,
    private readonly audit: AuditService,
  ) {}

  async requestSignupCode(phone: string, context: RequestContext): Promise<{ message: string }> {
    const request = { phone, purpose: 'SIGNUP' as const, ipAddress: context.ipAddress };
    if (await this.phoneIsRegistered(phone)) {
      await this.otp.notify(request, ACCOUNT_EXISTS_SMS);
    } else {
      await this.otp.request(request);
    }
    return { message: CODE_SENT_MESSAGE };
  }

  async signup(input: SignupInput, context: RequestContext): Promise<AuthResult> {
    await this.otp.verify({ phone: input.phone, purpose: 'SIGNUP', code: input.code });
    await this.assertAvailable(input.phone, input.email);

    const passwordHash = await this.passwords.hash(input.password);
    let user;
    try {
      user = await this.prisma.user.create({
        data: {
          phone: input.phone,
          phoneVerifiedAt: new Date(),
          email: input.email ?? null,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
          roles: { create: { role: 'RENTER' } },
        },
        select: profileSelect,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Un compte existe déjà avec ces informations.');
      }
      throw error;
    }

    const session = await this.sessions.create(user.id, context);
    await this.audit.record({ action: 'auth.signup', actorId: user.id, ...context });
    return { user: toAuthenticatedUser(user), session };
  }

  async login({ phone, password }: LoginInput, context: RequestContext): Promise<AuthResult> {
    await this.assertLoginAllowed(phone, context.ipAddress);

    const user = await this.prisma.user.findUnique({
      where: { phone },
      select: { ...profileSelect, passwordHash: true, status: true },
    });
    const valid = user?.passwordHash
      ? await this.passwords.verify(user.passwordHash, password)
      : await this.passwords.verifyAgainstDummy(password);

    if (!user || !valid) {
      await this.recordLoginFailure(phone, context);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException('Ce compte est suspendu. Contactez le support.');
    }

    await this.rateLimiter.reset(`login:phone:${phone}`);
    const session = await this.sessions.create(user.id, context);
    await this.audit.record({ action: 'auth.login', actorId: user.id, ...context });
    return { user: toAuthenticatedUser(user), session };
  }

  async logout(user: AuthenticatedUser, token: string, context: RequestContext): Promise<void> {
    await this.sessions.revoke(token);
    await this.audit.record({ action: 'auth.logout', actorId: user.id, ...context });
  }

  async requestPasswordReset(phone: string, context: RequestContext): Promise<{ message: string }> {
    if (await this.phoneIsRegistered(phone)) {
      await this.otp.request({ phone, purpose: 'PASSWORD_RESET', ipAddress: context.ipAddress });
    } else if (context.ipAddress) {
      await this.rateLimiter.consume(
        `otp:ip:${context.ipAddress}`,
        OTP_POLICY.maxPerIpPerHour,
        3600,
      );
    }
    return { message: CODE_SENT_MESSAGE };
  }

  async resetPassword(input: PasswordResetInput, context: RequestContext): Promise<void> {
    await this.otp.verify({ phone: input.phone, purpose: 'PASSWORD_RESET', code: input.code });
    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.prisma.user.update({
      where: { phone: input.phone },
      data: { passwordHash },
      select: { id: true },
    });
    const revokedSessions = await this.sessions.revokeAllForUser(user.id);
    await this.rateLimiter.reset(`login:phone:${input.phone}`);
    await this.audit.record({
      action: 'auth.password.reset',
      actorId: user.id,
      ...context,
      metadata: { revokedSessions },
    });
  }

  private async phoneIsRegistered(phone: string): Promise<boolean> {
    return (await this.prisma.user.count({ where: { phone } })) > 0;
  }

  private async assertAvailable(phone: string, email?: string): Promise<void> {
    if (await this.phoneIsRegistered(phone)) {
      throw new ConflictException('Un compte existe déjà avec ce numéro.');
    }
    if (email && (await this.prisma.user.count({ where: { email } })) > 0) {
      throw new ConflictException('Cette adresse e-mail est déjà utilisée.');
    }
  }

  private async assertLoginAllowed(phone: string, ipAddress?: string | null): Promise<void> {
    const checks = [
      this.rateLimiter.isExhausted(`login:phone:${phone}`, LOGIN_POLICY.maxFailuresPerPhone),
      ...(ipAddress
        ? [this.rateLimiter.isExhausted(`login:ip:${ipAddress}`, LOGIN_POLICY.maxFailuresPerIp)]
        : []),
    ];
    for (const { allowed, retryAfterSeconds } of await Promise.all(checks)) {
      if (!allowed) {
        throw new HttpException(
          `Trop de tentatives de connexion. Réessayez dans ${Math.ceil(retryAfterSeconds / 60)} min.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
  }

  private async recordLoginFailure(phone: string, context: RequestContext): Promise<void> {
    const { windowSeconds, maxFailuresPerPhone, maxFailuresPerIp } = LOGIN_POLICY;
    await this.rateLimiter.consume(`login:phone:${phone}`, maxFailuresPerPhone, windowSeconds);
    if (context.ipAddress) {
      await this.rateLimiter.consume(
        `login:ip:${context.ipAddress}`,
        maxFailuresPerIp,
        windowSeconds,
      );
    }
    await this.audit.record({
      action: 'auth.login.failed',
      targetType: 'phone',
      targetId: phone,
      ...context,
    });
  }
}
