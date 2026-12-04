import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { admissionMetadata, BetaService } from '../beta/beta.service.js';
import type { OtpChannel, UserStatus } from '../generated/prisma/client.js';
import { ACCOUNT_DELETED, EMAIL_NOT_VERIFIED } from '../common/http/error-codes.js';
import { OTP_POLICY, OtpService } from '../otp/otp.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import { LOGIN_POLICY, SIGNUP_POLICY } from './auth.constants.js';
import type {
  EmailVerificationInput,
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

export const CODE_SENT_MESSAGE = 'Si un compte correspond, un code vient de lui être envoyé.';

const INVALID_CREDENTIALS = 'Identifiant ou mot de passe incorrect.';
const INVALID_CODE = 'Code invalide ou expiré.';
const SUSPENDED = 'Ce compte est suspendu. Contactez le support.';

// Compte suspendu, ou supprimé (CU-DON-01) : la connexion est refusée avec un message adapté.
const inactiveAccount = (status: UserStatus) =>
  status === 'DELETED'
    ? new ForbiddenException({
        message:
          'Ce compte a été supprimé. Pour annuler la suppression, écrivez-nous dans les 30 jours.',
        code: ACCOUNT_DELETED,
      })
    : new ForbiddenException(SUSPENDED);

export interface AuthResult {
  user: AuthenticatedUser;
  session: { token: string; expiresAt: Date };
}

const channelOf = ({ kind }: LoginIdentifier): OtpChannel => (kind === 'email' ? 'EMAIL' : 'SMS');
const whereIdentifier = ({ kind, value }: LoginIdentifier) =>
  kind === 'email' ? { email: value } : { phone: value };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly rateLimiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly beta: BetaService,
  ) {}

  async signup(input: SignupInput, context: RequestContext): Promise<{ message: string }> {
    await this.consumeSignupQuota(context);
    const passwordHash = await this.passwords.hash(input.password);
    const profile = { firstName: input.firstName, lastName: input.lastName, passwordHash };

    const existing = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: {
        id: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        invitationCodeId: true,
        _count: { select: { sessions: true, identities: true } },
      },
    });
    // Une inscription jamais confirmée ni utilisée ne prouve rien : le vrai titulaire de l'adresse
    // peut la reprendre, ce qui empêche de bloquer une adresse en s'inscrivant à sa place.
    const claimable =
      existing &&
      !existing.emailVerifiedAt &&
      !existing.phoneVerifiedAt &&
      existing._count.sessions === 0 &&
      existing._count.identities === 0;
    if (existing && !claimable) {
      throw new ConflictException('Cette adresse e-mail est déjà utilisée.');
    }

    // Bêta fermée : le code est consommé dans la même transaction que la création du compte.
    const { user, admission } = await this.prisma.$transaction(async (tx) => {
      const admission = await this.beta.admit(
        tx,
        { code: input.invitationCode, phone: input.invitationPhone },
        existing?.invitationCodeId ?? null,
        context,
      );
      const invitationCodeId = admission.via === 'code' ? admission.invitationCodeId : undefined;
      const user = existing
        ? await tx.user.update({
            where: { id: existing.id },
            data: { ...profile, invitationCodeId },
          })
        : await tx.user.create({
            data: {
              ...profile,
              email: input.email,
              invitationCodeId,
              roles: { create: { role: 'RENTER' } },
            },
          });
      return { user, admission };
    });
    await this.otp.request({
      channel: 'EMAIL',
      recipient: input.email,
      purpose: 'EMAIL_VERIFICATION',
      ipAddress: context.ipAddress,
      accountId: user.id,
    });
    await this.audit.record({
      action: existing ? 'auth.signup.restarted' : 'auth.signup',
      actorId: user.id,
      ...context,
      ...(admission.via === 'open' ? {} : { metadata: admissionMetadata(admission) }),
    });
    return { message: `Un code de confirmation vient d’être envoyé à ${input.email}.` };
  }

  async requestEmailCode(
    identifier: LoginIdentifier,
    context: RequestContext,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: whereIdentifier(identifier),
      select: { id: true, email: true, emailVerifiedAt: true },
    });
    if (user && !user.emailVerifiedAt) {
      await this.otp.request({
        channel: 'EMAIL',
        recipient: user.email,
        purpose: 'EMAIL_VERIFICATION',
        ipAddress: context.ipAddress,
        accountId: user.id,
      });
    } else {
      await this.consumeAnonymousCodeQuota(context);
    }
    return { message: CODE_SENT_MESSAGE };
  }

  async verifyEmail(input: EmailVerificationInput, context: RequestContext): Promise<AuthResult> {
    const found = await this.prisma.user.findUnique({
      where: whereIdentifier(input.identifier),
      select: { id: true, email: true, emailVerifiedAt: true, status: true },
    });
    if (!found || found.emailVerifiedAt) throw new BadRequestException(INVALID_CODE);
    await this.otp.verify({
      channel: 'EMAIL',
      recipient: found.email,
      purpose: 'EMAIL_VERIFICATION',
      code: input.code,
    });
    if (found.status !== 'ACTIVE') throw inactiveAccount(found.status);

    const user = await this.prisma.user.update({
      where: { id: found.id },
      data: { emailVerifiedAt: new Date() },
      select: userSelect,
    });
    const session = await this.sessions.create(user.id, context);
    await this.audit.record({ action: 'auth.email.verified', actorId: user.id, ...context });
    return { user: toAuthenticatedUser(user), session };
  }

  async login({ identifier, password }: LoginInput, context: RequestContext): Promise<AuthResult> {
    await this.assertLoginAllowed(identifier, context.ipAddress);

    const user = await this.prisma.user.findUnique({
      where: whereIdentifier(identifier),
      select: userSelect,
    });
    const valid = user?.passwordHash
      ? await this.passwords.verify(user.passwordHash, password)
      : await this.passwords.verifyAgainstDummy(password);

    if (!user || !valid) {
      await this.recordLoginFailure(identifier, context);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (user.status !== 'ACTIVE') throw inactiveAccount(user.status);
    await this.rateLimiter.reset(loginKey(identifier));

    if (!user.emailVerifiedAt) {
      await this.sendVerificationCodeQuietly(user.id, user.email, context);
      throw new ForbiddenException({
        message: 'Confirmez votre adresse e-mail : un code vient de vous être envoyé.',
        code: EMAIL_NOT_VERIFIED,
      });
    }

    const session = await this.sessions.create(user.id, context);
    await this.audit.record({ action: 'auth.login', actorId: user.id, ...context });
    return { user: toAuthenticatedUser(user), session };
  }

  async logout(user: AuthenticatedUser, token: string, context: RequestContext): Promise<void> {
    await this.sessions.revoke(token);
    await this.audit.record({ action: 'auth.logout', actorId: user.id, ...context });
  }

  async requestPasswordReset(
    identifier: LoginIdentifier,
    context: RequestContext,
  ): Promise<{ message: string }> {
    const account = await this.prisma.user.findUnique({
      where: whereIdentifier(identifier),
      select: { id: true },
    });
    if (account) {
      await this.otp.request({
        channel: channelOf(identifier),
        recipient: identifier.value,
        purpose: 'PASSWORD_RESET',
        ipAddress: context.ipAddress,
        accountId: account.id,
      });
    } else {
      await this.consumeAnonymousCodeQuota(context);
    }
    return { message: CODE_SENT_MESSAGE };
  }

  async resetPassword(input: PasswordResetInput, context: RequestContext): Promise<void> {
    const { identifier } = input;
    await this.otp.verify({
      channel: channelOf(identifier),
      recipient: identifier.value,
      purpose: 'PASSWORD_RESET',
      code: input.code,
    });
    const passwordHash = await this.passwords.hash(input.password);
    const current = await this.prisma.user.findUniqueOrThrow({
      where: whereIdentifier(identifier),
      select: { id: true, email: true, phone: true, emailVerifiedAt: true, phoneVerifiedAt: true },
    });
    // Recevoir le code prouve la possession de l'adresse ou du numéro : il vaut vérification.
    const now = new Date();
    const user = await this.prisma.user.update({
      where: { id: current.id },
      data: {
        passwordHash,
        ...(identifier.kind === 'email'
          ? { emailVerifiedAt: current.emailVerifiedAt ?? now }
          : { phoneVerifiedAt: current.phoneVerifiedAt ?? now }),
      },
      select: { id: true },
    });
    const revokedSessions = await this.sessions.revokeAllForUser(user.id);
    await Promise.all([
      this.rateLimiter.reset(loginKey({ kind: 'email', value: current.email })),
      ...(current.phone
        ? [this.rateLimiter.reset(loginKey({ kind: 'phone', value: current.phone }))]
        : []),
    ]);
    await this.audit.record({
      action: 'auth.password.reset',
      actorId: user.id,
      ...context,
      metadata: { revokedSessions, channel: channelOf(identifier) },
    });
  }

  private async sendVerificationCodeQuietly(
    accountId: string,
    email: string,
    context: RequestContext,
  ) {
    try {
      await this.otp.request({
        channel: 'EMAIL',
        recipient: email,
        purpose: 'EMAIL_VERIFICATION',
        ipAddress: context.ipAddress,
        accountId,
      });
    } catch (error) {
      // Un code envoyé il y a moins d'une minute reste valable : la limite n'empêche pas la connexion.
      if (!(error instanceof HttpException && error.getStatus() === HttpStatus.TOO_MANY_REQUESTS)) {
        throw error;
      }
    }
  }

  private async consumeSignupQuota(context: RequestContext): Promise<void> {
    if (!context.ipAddress) return;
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

  private async consumeAnonymousCodeQuota(context: RequestContext): Promise<void> {
    if (!context.ipAddress) return;
    await this.rateLimiter.consume(`otp:ip:${context.ipAddress}`, OTP_POLICY.maxPerIpPerHour, 3600);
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
