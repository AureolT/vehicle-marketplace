import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { AuditService } from '../../audit/audit.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { REDIS } from '../../redis/redis.constants.js';
import {
  type AuthenticatedUser,
  type RequestContext,
  SessionService,
  toAuthenticatedUser,
  userSelect,
} from '../session.service.js';
import { GoogleIdentityProvider } from './google-identity.provider.js';

export const GOOGLE_FLOW = {
  stateTtlSeconds: 10 * 60,
  pendingTtlSeconds: 30 * 60,
} as const;

const PENDING_EXPIRED =
  'Votre connexion Google a expiré. Recommencez avec « Continuer avec Google ».';

export interface GoogleCompleteInput {
  phone: string;
  firstName?: string;
  lastName?: string;
}

export type GoogleFailureReason = 'compte-suspendu' | 'email-non-verifie' | 'email-existant';

export class GoogleCallbackError extends Error {
  constructor(readonly reason: GoogleFailureReason) {
    super(reason);
  }
}

export interface PendingGoogleSignup {
  subject: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

type Session = { token: string; expiresAt: Date };

export const DEFAULT_RETURN_PATH = '/compte';

// Seule une adresse du site est acceptée comme retour : jamais un autre domaine (« //pirate.example »).
export function safeReturnPath(value: string | undefined): string {
  return value && /^\/(?![/\\])\S*$/.test(value) ? value : DEFAULT_RETURN_PATH;
}

export type GoogleCallbackResult =
  | { kind: 'session'; user: AuthenticatedUser; session: Session; returnPath: string }
  | { kind: 'pending'; pendingToken: string };

@Injectable()
export class GoogleAuthService {
  constructor(
    private readonly provider: GoogleIdentityProvider,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  isEnabled(): boolean {
    return this.provider.isEnabled();
  }

  async start(returnPath?: string): Promise<{ url: string; state: string }> {
    if (!this.provider.isEnabled()) throw new NotFoundException('Connexion Google indisponible.');
    const { url, state, nonce, codeVerifier } = await this.provider.createAuthorization();
    await this.redis.set(
      `oauth:google:${state}`,
      JSON.stringify({ nonce, codeVerifier, returnPath: safeReturnPath(returnPath) }),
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
    const { nonce, codeVerifier, returnPath } = JSON.parse(stored) as {
      nonce: string;
      codeVerifier: string;
      returnPath?: string;
    };

    const profile = await this.provider.exchange(callbackUrl, { state, nonce, codeVerifier });
    const identity = await this.prisma.authIdentity.findUnique({
      where: { provider_subject: { provider: 'GOOGLE', subject: profile.subject } },
      select: { user: { select: userSelect } },
    });

    if (identity) {
      if (identity.user.status !== 'ACTIVE') throw new GoogleCallbackError('compte-suspendu');
      const session = await this.sessions.create(identity.user.id, context);
      await this.audit.record({
        action: 'auth.login',
        actorId: identity.user.id,
        ...context,
        metadata: { provider: 'google' },
      });
      return {
        kind: 'session',
        user: toAuthenticatedUser(identity.user),
        session,
        returnPath: safeReturnPath(returnPath),
      };
    }

    if (!profile.email || !profile.emailVerified) {
      throw new GoogleCallbackError('email-non-verifie');
    }
    const email = profile.email.toLowerCase();
    // Pas de rattachement automatique : l'e-mail du compte existant n'est pas encore vérifié,
    // le lier à Google donnerait l'accès à quiconque l'aurait saisi à l'inscription.
    if (await this.emailIsTaken(email)) throw new GoogleCallbackError('email-existant');

    const pending: PendingGoogleSignup = {
      subject: profile.subject,
      email,
      firstName: profile.firstName,
      lastName: profile.lastName,
    };
    const pendingToken = randomBytes(32).toString('base64url');
    await this.redis.set(
      `oauth:pending:${pendingToken}`,
      JSON.stringify(pending),
      'EX',
      GOOGLE_FLOW.pendingTtlSeconds,
    );
    return { kind: 'pending', pendingToken };
  }

  async getPending(pendingToken: string | undefined): Promise<PendingGoogleSignup | null> {
    if (!pendingToken) return null;
    const stored = await this.redis.get(`oauth:pending:${pendingToken}`);
    return stored ? (JSON.parse(stored) as PendingGoogleSignup) : null;
  }

  async complete(
    pendingToken: string | undefined,
    input: GoogleCompleteInput,
    context: RequestContext,
  ): Promise<{ user: AuthenticatedUser; session: Session }> {
    const pending = await this.getPending(pendingToken);
    if (!pending) throw new BadRequestException(PENDING_EXPIRED);

    const firstName = input.firstName ?? pending.firstName;
    const lastName = input.lastName ?? pending.lastName;
    if (!firstName || !lastName) {
      throw new BadRequestException('Le prénom et le nom sont obligatoires.');
    }
    if ((await this.prisma.user.count({ where: { phone: input.phone } })) > 0) {
      throw new ConflictException(
        'Un compte existe déjà avec ce numéro. Connectez-vous avec votre mot de passe.',
      );
    }
    if (await this.emailIsTaken(pending.email)) {
      throw new ConflictException('Un compte existe déjà avec cette adresse e-mail.');
    }

    let user;
    try {
      user = await this.prisma.user.create({
        data: {
          phone: input.phone,
          email: pending.email,
          emailVerifiedAt: new Date(),
          firstName,
          lastName,
          roles: { create: { role: 'RENTER' } },
          identities: {
            create: { provider: 'GOOGLE', subject: pending.subject, email: pending.email },
          },
        },
        select: userSelect,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Un compte existe déjà avec ces informations.');
      }
      throw error;
    }
    await this.redis.del(`oauth:pending:${pendingToken}`);
    await this.audit.record({
      action: 'auth.signup',
      actorId: user.id,
      ...context,
      metadata: { provider: 'google' },
    });
    const session = await this.sessions.create(user.id, context);
    return { user: toAuthenticatedUser(user), session };
  }

  private async emailIsTaken(email: string): Promise<boolean> {
    return (await this.prisma.user.count({ where: { email } })) > 0;
  }
}
