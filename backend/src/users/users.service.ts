import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnprocessableEntityException,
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
import { PHONE_NOT_VERIFIED } from '../common/http/error-codes.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import type {
  ChangePasswordInput,
  EmailChangeInput,
  UpdateProfileInput,
  VerifyPhoneInput,
} from './users.schemas.js';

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

  async setPhone(
    user: AuthenticatedUser,
    phone: string,
    context: RequestContext,
  ): Promise<{ message: string }> {
    if (phone === user.phone && user.phoneVerified) {
      throw new ConflictException('Ce numéro est déjà vérifié.');
    }
    if (phone !== user.phone) {
      const taken = await this.prisma.user.count({ where: { phone, NOT: { id: user.id } } });
      if (taken > 0) throw new ConflictException('Ce numéro est déjà utilisé par un autre compte.');
      try {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { phone, phoneVerifiedAt: null },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException('Ce numéro est déjà utilisé par un autre compte.');
        }
        throw error;
      }
      await this.audit.record({
        action: user.phone ? 'user.phone.changed' : 'user.phone.added',
        actorId: user.id,
        ...context,
      });
    }
    await this.otp.request({
      channel: 'SMS',
      recipient: phone,
      purpose: 'PHONE_VERIFICATION',
      ipAddress: context.ipAddress,
      accountId: user.id,
    });
    return { message: `Code envoyé au ${phone}.` };
  }

  async requestPhoneVerification(
    user: AuthenticatedUser,
    context: RequestContext,
  ): Promise<{ message: string }> {
    const phone = requirePhone(user);
    if (user.phoneVerified) throw new ConflictException('Ce numéro est déjà vérifié.');
    await this.otp.request({
      channel: 'SMS',
      recipient: phone,
      purpose: 'PHONE_VERIFICATION',
      ipAddress: context.ipAddress,
      accountId: user.id,
    });
    return { message: CODE_SENT_MESSAGE };
  }

  async verifyPhone(
    user: AuthenticatedUser,
    input: VerifyPhoneInput,
    context: RequestContext,
  ): Promise<AuthenticatedUser> {
    const phone = requirePhone(user);
    if (user.phoneVerified) throw new ConflictException('Ce numéro est déjà vérifié.');
    await this.otp.verify({
      channel: 'SMS',
      recipient: phone,
      purpose: 'PHONE_VERIFICATION',
      code: input.code,
    });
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
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { firstName: input.firstName, lastName: input.lastName },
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

  async requestEmailChange(
    user: AuthenticatedUser,
    email: string,
    context: RequestContext,
  ): Promise<{ message: string }> {
    if (email === user.email) throw new ConflictException('C’est déjà votre adresse e-mail.');
    await this.assertEmailAvailable(user, email);
    await this.otp.request({
      channel: 'EMAIL',
      recipient: email,
      purpose: 'EMAIL_VERIFICATION',
      ipAddress: context.ipAddress,
      accountId: user.id,
    });
    return { message: `Code envoyé à ${email}.` };
  }

  // L'ancienne adresse reste en place tant que la nouvelle n'est pas confirmée :
  // la session, qui exige une adresse confirmée, n'est jamais interrompue.
  async changeEmail(
    user: AuthenticatedUser,
    input: EmailChangeInput,
    context: RequestContext,
  ): Promise<AuthenticatedUser> {
    await this.assertEmailAvailable(user, input.email);
    await this.otp.verify({
      channel: 'EMAIL',
      recipient: input.email,
      purpose: 'EMAIL_VERIFICATION',
      code: input.code,
    });
    let updated;
    try {
      updated = await this.prisma.user.update({
        where: { id: user.id },
        data: { email: input.email, emailVerifiedAt: new Date() },
        select: userSelect,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Cette adresse e-mail est déjà utilisée.');
      }
      throw error;
    }
    await this.rateLimiter.reset(`login:email:${user.email}`);
    await this.audit.record({
      action: 'user.email.changed',
      actorId: user.id,
      ...context,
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
    if (!user.phoneVerified) {
      throw new ForbiddenException({
        message: 'Vérifiez votre numéro de téléphone pour proposer un véhicule.',
        code: PHONE_NOT_VERIFIED,
      });
    }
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

  private async assertEmailAvailable(user: AuthenticatedUser, email: string): Promise<void> {
    const taken = await this.prisma.user.count({ where: { email, NOT: { id: user.id } } });
    if (taken > 0) throw new ConflictException('Cette adresse e-mail est déjà utilisée.');
  }
}

function requirePhone(user: AuthenticatedUser): string {
  if (!user.phone)
    throw new UnprocessableEntityException('Ajoutez d’abord un numéro de téléphone.');
  return user.phone;
}
