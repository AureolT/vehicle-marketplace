import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { CODE_SENT_MESSAGE } from '../auth/auth.service.js';
import { PasswordService } from '../auth/password.service.js';
import {
  type AuthenticatedUser,
  type RequestContext,
  SessionService,
  toAuthenticatedUser,
  userSelect,
} from '../auth/session.service.js';
import { OtpService } from '../otp/otp.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import type { ChangePasswordInput, UpdateProfileInput, VerifyPhoneInput } from './users.schemas.js';

const PASSWORD_CHANGE_POLICY = { maxFailures: 5, windowSeconds: 15 * 60 } as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly rateLimiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly otp: OtpService,
  ) {}

  async requestPhoneVerification(
    user: AuthenticatedUser,
    context: RequestContext,
  ): Promise<{ message: string }> {
    if (user.phoneVerified) throw new ConflictException('Ce numéro est déjà vérifié.');
    await this.otp.request({
      phone: user.phone,
      purpose: 'PHONE_VERIFICATION',
      ipAddress: context.ipAddress,
    });
    return { message: CODE_SENT_MESSAGE };
  }

  async verifyPhone(
    user: AuthenticatedUser,
    input: VerifyPhoneInput,
    context: RequestContext,
  ): Promise<AuthenticatedUser> {
    if (user.phoneVerified) throw new ConflictException('Ce numéro est déjà vérifié.');
    await this.otp.verify({ phone: user.phone, purpose: 'PHONE_VERIFICATION', code: input.code });
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { phoneVerifiedAt: new Date() },
      select: userSelect,
    });
    await this.audit.record({ action: 'user.phone.verified', actorId: user.id, ...context });
    return toAuthenticatedUser(updated);
  }

  async updateProfile(
    user: AuthenticatedUser,
    input: UpdateProfileInput,
    context: RequestContext,
  ): Promise<AuthenticatedUser> {
    const emailChanged = input.email !== undefined && input.email !== user.email;
    if (emailChanged) {
      const taken = await this.prisma.user.count({
        where: { email: input.email, NOT: { id: user.id } },
      });
      if (taken > 0) throw new ConflictException('Cette adresse e-mail est déjà utilisée.');
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        firstName: input.firstName,
        lastName: input.lastName,
        ...(emailChanged ? { email: input.email, emailVerifiedAt: null } : {}),
      },
      select: userSelect,
    });
    await this.audit.record({
      action: 'user.profile.updated',
      actorId: user.id,
      ...context,
      metadata: {
        fields: Object.entries(input)
          .filter(([, value]) => value !== undefined)
          .map(([key]) => key),
      },
    });
    return toAuthenticatedUser(updated);
  }

  async changePassword(
    user: AuthenticatedUser,
    sessionToken: string,
    input: ChangePasswordInput,
    context: RequestContext,
  ): Promise<void> {
    const limiterKey = `password-change:${user.id}`;
    const { passwordHash } = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { passwordHash: true },
    });

    if (passwordHash) {
      const { allowed, retryAfterSeconds } = await this.rateLimiter.isExhausted(
        limiterKey,
        PASSWORD_CHANGE_POLICY.maxFailures,
      );
      if (!allowed) {
        throw new HttpException(
          `Trop de tentatives. Réessayez dans ${Math.ceil(retryAfterSeconds / 60)} min.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const valid =
        input.currentPassword !== undefined &&
        (await this.passwords.verify(passwordHash, input.currentPassword));
      if (!valid) {
        await this.rateLimiter.consume(
          limiterKey,
          PASSWORD_CHANGE_POLICY.maxFailures,
          PASSWORD_CHANGE_POLICY.windowSeconds,
        );
        throw new BadRequestException('Mot de passe actuel incorrect.');
      }
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await this.passwords.hash(input.newPassword) },
    });
    const revokedSessions = await this.sessions.revokeAllForUser(user.id, sessionToken);
    await this.rateLimiter.reset(limiterKey);
    await this.audit.record({
      action: passwordHash ? 'user.password.changed' : 'user.password.set',
      actorId: user.id,
      ...context,
      metadata: { revokedSessions },
    });
  }

  async becomeOwner(user: AuthenticatedUser, context: RequestContext): Promise<AuthenticatedUser> {
    const { count } = await this.prisma.userRole.createMany({
      data: { userId: user.id, role: 'OWNER' },
      skipDuplicates: true,
    });
    if (count === 1) {
      await this.audit.record({
        action: 'user.role.granted',
        actorId: user.id,
        targetType: 'user',
        targetId: user.id,
        ...context,
        metadata: { role: 'OWNER' },
      });
    }
    const refreshed = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: userSelect,
    });
    return toAuthenticatedUser(refreshed);
  }
}
