import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { AuditService } from '../../audit/audit.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { OtpService } from '../../otp/otp.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { REDIS } from '../../redis/redis.constants.js';
import { CODE_SENT_MESSAGE } from '../auth.service.js';
import {
  type AuthenticatedUser,
  type RequestContext,
  SessionService,
  toAuthenticatedUser,
  userSelect,
} from '../session.service.js';
import { GoogleIdentityProvider, type GoogleProfile } from './google-identity.provider.js';

export const GOOGLE_FLOW = {
  stateTtlSeconds: 10 * 60,
  pendingTtlSeconds: 30 * 60,
} as const;

const PENDING_EXPIRED =
  'Votre connexion Google a expiré. Recommencez avec « Continuer avec Google ».';

export interface GoogleCompleteInput {
  phone: string;
  code: string;
  firstName?: string;
  lastName?: string;
}

type Session = { token: string; expiresAt: Date };

export type GoogleCallbackResult =
  | { kind: 'session'; user: AuthenticatedUser; session: Session }
  | { kind: 'pending'; pendingToken: string };

@Injectable()
export class GoogleAuthService {
  constructor(
    private readonly provider: GoogleIdentityProvider,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly otp: OtpService,
    private readonly audit: AuditService,
  ) {}

  isEnabled(): boolean {
    return this.provider.isEnabled();
  }

  async start(): Promise<{ url: string; state: string }> {
    if (!this.provider.isEnabled()) throw new NotFoundException('Connexion Google indisponible.');
    const { url, state, nonce, codeVerifier } = await this.provider.createAuthorization();
    await this.redis.set(
      `oauth:google:${state}`,
      JSON.stringify({ nonce, codeVerifier }),
      'EX',
      GOOGLE_FLOW.stateTtlSeconds,
    );
    return { url, state };
  }

  async handleCallback(
    callbackUrl: URL,
    browserState: string | undefined,
    context: RequestContext,
  ): Promise<GoogleCallbackResult> {
    const state = callbackUrl.searchParams.get('state');
    if (!state || state !== browserState || callbackUrl.searchParams.has('error')) {
      throw new BadRequestException('Réponse Google invalide.');
    }
    const stored = await this.redis.getdel(`oauth:google:${state}`);
    if (!stored) throw new BadRequestException('Réponse Google expirée.');
    const { nonce, codeVerifier } = JSON.parse(stored) as { nonce: string; codeVerifier: string };

    const profile = await this.provider.exchange(callbackUrl, { state, nonce, codeVerifier });
    const identity = await this.prisma.authIdentity.findUnique({
      where: { provider_subject: { provider: 'GOOGLE', subject: profile.subject } },
      select: { user: { select: userSelect } },
    });

    if (identity) {
      if (identity.user.status !== 'ACTIVE') {
        throw new ForbiddenException('Ce compte est suspendu. Contactez le support.');
      }
      const session = await this.sessions.create(identity.user.id, context);
      await this.audit.record({
        action: 'auth.login',
        actorId: identity.user.id,
        ...context,
        metadata: { provider: 'google' },
      });
      return { kind: 'session', user: toAuthenticatedUser(identity.user), session };
    }

    const pendingToken = randomBytes(32).toString('base64url');
    await this.redis.set(
      `oauth:pending:${pendingToken}`,
      JSON.stringify(profile),
      'EX',
      GOOGLE_FLOW.pendingTtlSeconds,
    );
    return { kind: 'pending', pendingToken };
  }

  async getPending(pendingToken: string | undefined): Promise<GoogleProfile | null> {
    if (!pendingToken) return null;
    const stored = await this.redis.get(`oauth:pending:${pendingToken}`);
    return stored ? (JSON.parse(stored) as GoogleProfile) : null;
  }

  async requestPhoneCode(
    pendingToken: string | undefined,
    phone: string,
    context: RequestContext,
  ): Promise<{ message: string }> {
    if (!(await this.getPending(pendingToken))) throw new BadRequestException(PENDING_EXPIRED);
    await this.otp.request({ phone, purpose: 'SIGNUP', ipAddress: context.ipAddress });
    return { message: CODE_SENT_MESSAGE };
  }

  async complete(
    pendingToken: string | undefined,
    input: GoogleCompleteInput,
    context: RequestContext,
  ): Promise<{ user: AuthenticatedUser; session: Session }> {
    const pending = await this.getPending(pendingToken);
    if (!pending) throw new BadRequestException(PENDING_EXPIRED);

    const existing = await this.prisma.user.findUnique({
      where: { phone: input.phone },
      select: {
        ...userSelect,
        identities: { where: { provider: 'GOOGLE' }, select: { id: true } },
      },
    });
    const firstName = input.firstName ?? pending.firstName;
    const lastName = input.lastName ?? pending.lastName;
    if (!existing && (!firstName || !lastName)) {
      throw new BadRequestException('Le prénom et le nom sont obligatoires.');
    }

    await this.otp.verify({ phone: input.phone, purpose: 'SIGNUP', code: input.code });
    await this.redis.del(`oauth:pending:${pendingToken}`);

    try {
      const user = existing
        ? await this.linkToExistingUser(existing, pending, context)
        : await this.createUser(
            input.phone,
            firstName as string,
            lastName as string,
            pending,
            context,
          );
      const session = await this.sessions.create(user.id, context);
      return { user, session };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ce compte Google est déjà lié à un compte Dohoun.');
      }
      throw error;
    }
  }

  private async linkToExistingUser(
    existing: Prisma.UserGetPayload<{ select: typeof userSelect }> & {
      identities: { id: string }[];
    },
    pending: GoogleProfile,
    context: RequestContext,
  ): Promise<AuthenticatedUser> {
    if (existing.status !== 'ACTIVE') {
      throw new ForbiddenException('Ce compte est suspendu. Contactez le support.');
    }
    if (existing.identities.length > 0) {
      throw new ConflictException('Ce compte Dohoun est déjà lié à un autre compte Google.');
    }
    await this.prisma.authIdentity.create({
      data: {
        userId: existing.id,
        provider: 'GOOGLE',
        subject: pending.subject,
        email: pending.email,
      },
    });
    await this.audit.record({
      action: 'auth.google.linked',
      actorId: existing.id,
      ...context,
    });
    return toAuthenticatedUser(existing);
  }

  private async createUser(
    phone: string,
    firstName: string,
    lastName: string,
    pending: GoogleProfile,
    context: RequestContext,
  ): Promise<AuthenticatedUser> {
    const emailAvailable =
      pending.email &&
      pending.emailVerified &&
      (await this.prisma.user.count({ where: { email: pending.email } })) === 0;
    const user = await this.prisma.user.create({
      data: {
        phone,
        phoneVerifiedAt: new Date(),
        email: emailAvailable ? pending.email : null,
        emailVerifiedAt: emailAvailable ? new Date() : null,
        firstName,
        lastName,
        roles: { create: { role: 'RENTER' } },
        identities: {
          create: { provider: 'GOOGLE', subject: pending.subject, email: pending.email },
        },
      },
      select: userSelect,
    });
    await this.audit.record({
      action: 'auth.signup',
      actorId: user.id,
      ...context,
      metadata: { provider: 'google' },
    });
    return toAuthenticatedUser(user);
  }
}
