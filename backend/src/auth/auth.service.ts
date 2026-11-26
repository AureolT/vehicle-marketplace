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
import { LOGIN_POLICY, SIGNUP_POLICY } from './auth.constants.js';
import type {
  LoginIdentifier,
  LoginInput,
  PasswordResetInput,
  SignupInput,
} from './auth.schemas.js';
import { PasswordService } from './password.service.js';
import {
  type AuthenticatedUser,
  type RequestContext,
  SessionService,
  toAuthenticatedUser,
  userSelect,
} from './session.service.js';

export const CODE_SENT_MESSAGE =
  'Si ce numéro peut recevoir un code, un SMS vient de lui être envoyé.';
const INVALID_CREDENTIALS = 'Identifiant ou mot de passe incorrect.';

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

  async signup(input: SignupInput, context: RequestContext): Promise<AuthResult> {
    if (context.ipAddress) {
      const { allowed, retryAfterSeconds } = await this.rateLimiter.consume(
        `signup:ip:${context.ipAddress}`,
        SIGNUP_POLICY.maxPerIpPerHour,
        3600,
      );
      if (!allowed) {
        throw new HttpException(
          `Trop d'inscriptions depuis cette connexion. Réessayez dans ${Math.ceil(retryAfterSeconds / 60)} min.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    await this.assertAvailable(input.phone, input.email);

    const passwordHash = await this.passwords.hash(input.password);
    let user;
    try {
      user = await this.prisma.user.create({
        data: {
          phone: input.phone,
          email: input.email,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
          roles: { create: { role: 'RENTER' } },
        },
        select: userSelect,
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

  async login({ identifier, password }: LoginInput, context: RequestContext): Promise<AuthResult> {
    await this.assertLoginAllowed(identifier, context.ipAddress);

    const user = await this.prisma.user.findUnique({
      where:
        identifier.kind === 'email' ? { email: identifier.value } : { phone: identifier.value },
      select: userSelect,
    });
    const valid = user?.passwordHash
      ? await this.passwords.verify(user.passwordHash, password)
      : await this.passwords.verifyAgainstDummy(password);

    if (!user || !valid) {
      await this.recordLoginFailure(identifier, context);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException('Ce compte est suspendu. Contactez le support.');
    }

    await this.rateLimiter.reset(loginKey(identifier));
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
    const current = await this.prisma.user.findUniqueOrThrow({
      where: { phone: input.phone },
      select: { id: true, email: true, phoneVerifiedAt: true },
    });
    // Le code SMS prouve la possession du numéro : il vaut vérification du téléphone.
    const user = await this.prisma.user.update({
      where: { id: current.id },
      data: { passwordHash, phoneVerifiedAt: current.phoneVerifiedAt ?? new Date() },
      select: { id: true },
    });
    const revokedSessions = await this.sessions.revokeAllForUser(user.id);
    await Promise.all([
      this.rateLimiter.reset(loginKey({ kind: 'phone', value: input.phone })),
      this.rateLimiter.reset(loginKey({ kind: 'email', value: current.email })),
    ]);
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

  private async assertAvailable(phone: string, email: string): Promise<void> {
    if (await this.phoneIsRegistered(phone)) {
      throw new ConflictException('Un compte existe déjà avec ce numéro.');
    }
    if ((await this.prisma.user.count({ where: { email } })) > 0) {
      throw new ConflictException('Cette adresse e-mail est déjà utilisée.');
    }
  }

  private async assertLoginAllowed(
    identifier: LoginIdentifier,
    ipAddress?: string | null,
  ): Promise<void> {
    const checks = [
      this.rateLimiter.isExhausted(loginKey(identifier), LOGIN_POLICY.maxFailuresPerAccount),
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

  private async recordLoginFailure(
    identifier: LoginIdentifier,
    context: RequestContext,
  ): Promise<void> {
    const { windowSeconds, maxFailuresPerAccount, maxFailuresPerIp } = LOGIN_POLICY;
    await this.rateLimiter.consume(loginKey(identifier), maxFailuresPerAccount, windowSeconds);
    if (context.ipAddress) {
      await this.rateLimiter.consume(
        `login:ip:${context.ipAddress}`,
        maxFailuresPerIp,
        windowSeconds,
      );
    }
    await this.audit.record({
      action: 'auth.login.failed',
      targetType: identifier.kind,
      targetId: identifier.value,
      ...context,
    });
  }
}

const loginKey = ({ kind, value }: LoginIdentifier) => `login:${kind}:${value}`;
