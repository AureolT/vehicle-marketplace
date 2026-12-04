import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { AuditService } from '../../audit/audit.service.js';
import {
  type Admission,
  admissionMetadata,
  BetaService,
  type Invitation,
  InvitationError,
} from '../../beta/beta.service.js';
import { INVITATION_REQUIRED } from '../../common/http/error-codes.js';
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
  firstName: string;
  lastName: string;
}

export type GoogleFailureReason =
  | 'compte-suspendu'
  | 'email-non-verifie'
  | 'email-existant'
  | 'email-non-confirme'
  | 'invitation-requise'
  | 'invitation-invalide'
  | 'trop-de-tentatives';

export class GoogleCallbackError extends Error {
  constructor(readonly reason: GoogleFailureReason) {
    super(reason);
  }
}

// Refus de la bêta fermée pendant le retour de Google : raison lisible dans l'adresse de retour.
function invitationFailure(error: unknown): unknown {
  if (error instanceof InvitationError) {
    return new GoogleCallbackError(
      error.code === INVITATION_REQUIRED ? 'invitation-requise' : 'invitation-invalide',
    );
  }
  if (error instanceof HttpException && error.getStatus() === HttpStatus.TOO_MANY_REQUESTS) {
    return new GoogleCallbackError('trop-de-tentatives');
  }
  return error;
}

export interface PendingGoogleSignup {
  subject: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  // Bêta fermée : code ou numéro invité, transmis au départ vers Google.
  invitation?: Invitation;
}

interface GoogleState {
  nonce: string;
  codeVerifier: string;
  returnPath?: string;
  invitation?: Invitation;
}

type Session = { token: string; expiresAt: Date };

export const DEFAULT_RETURN_PATH = '/compte';
export const WELCOME_PATH = '/compte/bienvenue';

// Seule une adresse du site est acceptée comme retour : jamais un autre domaine (« //pirate.example »).
export function safeReturnPath(value: string | undefined): string {
  return value && /^\/(?![/\\])\S*$/.test(value) ? value : DEFAULT_RETURN_PATH;
}

export type GoogleCallbackResult =
  | {
      kind: 'session';
      user: AuthenticatedUser;
      session: Session;
      returnPath: string;
      created: boolean;
    }
  | { kind: 'pending'; pendingToken: string };

@Injectable()
export class GoogleAuthService {
  constructor(
    private readonly provider: GoogleIdentityProvider,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly beta: BetaService,
  ) {}

  isEnabled(): boolean {
    return this.provider.isEnabled();
  }

  async start(
    returnPath?: string,
    invitation: Invitation = {},
  ): Promise<{ url: string; state: string }> {
    if (!this.provider.isEnabled()) throw new NotFoundException('Connexion Google indisponible.');
    const { url, state, nonce, codeVerifier } = await this.provider.createAuthorization();
    const stored: GoogleState = {
      nonce,
      codeVerifier,
      returnPath: returnPath ? safeReturnPath(returnPath) : undefined,
      invitation,
    };
    await this.redis.set(
      `oauth:google:${state}`,
      JSON.stringify(stored),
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
    const { nonce, codeVerifier, returnPath, invitation } = JSON.parse(stored) as GoogleState;

    const profile = await this.provider.exchange(callbackUrl, { state, nonce, codeVerifier });
    const identity = await this.prisma.authIdentity.findUnique({
      where: { provider_subject: { provider: 'GOOGLE', subject: profile.subject } },
      select: { user: { select: userSelect } },
    });

    if (identity) {
      if (identity.user.status !== 'ACTIVE') throw new GoogleCallbackError('compte-suspendu');
      if (!identity.user.emailVerifiedAt) {
        // Google atteste l'adresse : elle confirme celle du compte si c'est la même.
        const sameEmail =
          profile.emailVerified && profile.email?.toLowerCase() === identity.user.email;
        if (!sameEmail) throw new GoogleCallbackError('email-non-confirme');
        await this.prisma.user.update({
          where: { id: identity.user.id },
          data: { emailVerifiedAt: new Date() },
        });
      }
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
        created: false,
      };
    }

    if (!profile.email || !profile.emailVerified) {
      throw new GoogleCallbackError('email-non-verifie');
    }
    const email = profile.email.toLowerCase();
    if (await this.emailBelongsToActiveAccount(email)) {
      throw new GoogleCallbackError('email-existant');
    }

    const pending: PendingGoogleSignup = {
      subject: profile.subject,
      email,
      firstName: profile.firstName,
      lastName: profile.lastName,
      invitation,
    };
    if (pending.firstName && pending.lastName) {
      const { user, session } = await this.createUser(
        pending,
        pending.firstName,
        pending.lastName,
        context,
      ).catch((error: unknown) => {
        throw invitationFailure(error);
      });
      return {
        kind: 'session',
        user,
        session,
        // Nouveau compte sans page de destination : il découvre « Que souhaitez-vous faire ? ».
        returnPath: returnPath ? safeReturnPath(returnPath) : WELCOME_PATH,
        created: true,
      };
    }

    // Bêta fermée : prévenir avant de demander le prénom et le nom ; le code est consommé à la fin.
    if (!(await this.unconfirmedAccount(email))?.invitationCodeId) {
      await this.beta.check(invitation ?? {}, context).catch((error: unknown) => {
        throw invitationFailure(error);
      });
    }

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
    if (await this.emailBelongsToActiveAccount(pending.email)) {
      throw new ConflictException('Un compte existe déjà avec cette adresse e-mail.');
    }
    const result = await this.createUser(pending, input.firstName, input.lastName, context);
    await this.redis.del(`oauth:pending:${pendingToken}`);
    return result;
  }

  private async createUser(
    pending: PendingGoogleSignup,
    firstName: string,
    lastName: string,
    context: RequestContext,
  ): Promise<{ user: AuthenticatedUser; session: Session }> {
    const profile = { firstName, lastName, emailVerifiedAt: new Date() };
    const identity = {
      provider: 'GOOGLE' as const,
      subject: pending.subject,
      email: pending.email,
    };
    // Une inscription par e-mail jamais confirmée avec la même adresse est reprise : Google prouve
    // la possession de l'adresse, et le mot de passe choisi par un inconnu est effacé.
    const unconfirmed = await this.unconfirmedAccount(pending.email);
    let user;
    let admission: Admission;
    try {
      // Bêta fermée : le code est consommé dans la même transaction que la création du compte.
      ({ user, admission } = await this.prisma.$transaction(async (tx) => {
        const admission = await this.beta.admit(
          tx,
          pending.invitation ?? {},
          unconfirmed?.invitationCodeId ?? null,
          context,
        );
        const invitationCodeId = admission.via === 'code' ? admission.invitationCodeId : undefined;
        const user = unconfirmed
          ? await tx.user.update({
              where: { id: unconfirmed.id },
              data: {
                ...profile,
                passwordHash: null,
                invitationCodeId,
                identities: { create: identity },
              },
              select: userSelect,
            })
          : await tx.user.create({
              data: {
                ...profile,
                email: pending.email,
                invitationCodeId,
                roles: { create: { role: 'RENTER' } },
                identities: { create: identity },
              },
              select: userSelect,
            });
        return { user, admission };
      }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Un compte existe déjà avec ces informations.');
      }
      throw error;
    }
    await this.audit.record({
      action: unconfirmed ? 'auth.signup.restarted' : 'auth.signup',
      actorId: user.id,
      ...context,
      metadata: {
        provider: 'google',
        ...(admission.via === 'open' ? {} : admissionMetadata(admission)),
      },
    });
    const session = await this.sessions.create(user.id, context);
    return { user: toAuthenticatedUser(user), session };
  }

  // Inscription par e-mail jamais confirmée avec cette adresse (emailBelongsToActiveAccount a écarté
  // les autres), que Google peut reprendre.
  private unconfirmedAccount(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      select: { id: true, invitationCodeId: true },
    });
  }

  // Pas de rattachement automatique à un compte confirmé ou déjà utilisé : son titulaire se
  // connecte avec son mot de passe (le rattachement depuis le compte viendra plus tard).
  private async emailBelongsToActiveAccount(email: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        _count: { select: { sessions: true, identities: true } },
      },
    });
    return (
      !!user &&
      (!!user.emailVerifiedAt ||
        !!user.phoneVerifiedAt ||
        user._count.sessions > 0 ||
        user._count.identities > 0)
    );
  }
}
