import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../auth/session.service.js';
import { INVITATION_INVALID, INVITATION_REQUIRED } from '../common/http/error-codes.js';
import type { Env } from '../config/env.schema.js';
import type { InvitationCode, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import type { CreateInvitationInput } from './beta.schemas.js';
import {
  generateInvitationCode,
  hashInvitationCode,
  normalizeInvitationCode,
} from './invitation-code.js';

export const BETA_POLICY = {
  // Codes faux ou épuisés tolérés par connexion et par heure, avant 429.
  maxFailuresPerIpPerHour: 10,
  listLimit: 500,
} as const;

const REQUIRED_MESSAGE = "Un code d'invitation est nécessaire pendant la bêta.";
const INVALID_MESSAGE = "Code d'invitation invalide ou expiré.";
const NO_AGENCY_INVITATION = "Aucune invitation d'agence en attente pour ce numéro.";

// Refus d'une inscription pendant la bêta fermée : le code permet à l'inscription Google de
// renvoyer une raison lisible dans l'adresse de retour.
export class InvitationError extends BadRequestException {
  constructor(
    readonly code: typeof INVITATION_REQUIRED | typeof INVITATION_INVALID,
    message: string,
  ) {
    super({ message, code });
  }
}

export interface Invitation {
  // Code saisi, tel quel.
  code?: string;
  // Numéro invité par une agence : dispense de code tant que l'invitation est en attente.
  phone?: string;
}

export type Admission =
  | { via: 'open' | 'existing' | 'agency' }
  | { via: 'code'; invitationCodeId: string; label: string };

// Journal d'audit : comment le compte a été admis, avec le libellé du code mais jamais le code.
export const admissionMetadata = (admission: Admission) =>
  admission.via === 'code'
    ? { admission: admission.via, invitationLabel: admission.label }
    : { admission: admission.via };

export type InvitationStatus = 'ACTIVE' | 'DISABLED' | 'EXPIRED' | 'USED_UP';

export function invitationStatus(invitation: InvitationCode, now = new Date()): InvitationStatus {
  if (invitation.disabledAt) return 'DISABLED';
  if (invitation.expiresAt <= now) return 'EXPIRED';
  if (invitation.usedCount >= invitation.maxUses) return 'USED_UP';
  return 'ACTIVE';
}

export const toInvitationDto = (invitation: InvitationCode, now = new Date()) => ({
  id: invitation.id,
  label: invitation.label,
  hint: invitation.hint,
  maxUses: invitation.maxUses,
  usedCount: invitation.usedCount,
  expiresAt: invitation.expiresAt.toISOString(),
  disabledAt: invitation.disabledAt?.toISOString() ?? null,
  createdAt: invitation.createdAt.toISOString(),
  status: invitationStatus(invitation, now),
});

// Bêta fermée (CU-BETA-01) : codes d'invitation et admission des nouveaux comptes.
@Injectable()
export class BetaService {
  inviteOnly: boolean;
  private readonly contactEmail: string | null;
  private readonly secret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimiter: RateLimiter,
    private readonly audit: AuditService,
    config: ConfigService<Env, true>,
  ) {
    this.inviteOnly = config.get('BETA_INVITE_ONLY', { infer: true });
    this.contactEmail = config.get('CONTACT_EMAIL', { infer: true }) ?? null;
    this.secret = config.get('OTP_SECRET', { infer: true });
  }

  status() {
    return { inviteOnly: this.inviteOnly, contactEmail: this.contactEmail };
  }

  // Admission d'un nouveau compte, dans la transaction qui le crée : le code est consommé avec lui,
  // et une seule des inscriptions simultanées prend la dernière utilisation. `existingCodeId` :
  // inscription non confirmée reprise, déjà admise.
  async admit(
    tx: Prisma.TransactionClient,
    invitation: Invitation,
    existingCodeId: string | null,
    context: RequestContext,
  ): Promise<Admission> {
    if (!this.inviteOnly) return { via: 'open' };
    if (existingCodeId) return { via: 'existing' };
    await this.assertAttemptsLeft(context);
    if (invitation.code) {
      const codeHash = this.hashOf(invitation.code);
      const now = new Date();
      const { count } = codeHash
        ? await tx.invitationCode.updateMany({
            where: {
              codeHash,
              disabledAt: null,
              expiresAt: { gt: now },
              usedCount: { lt: this.prisma.invitationCode.fields.maxUses },
            },
            data: { usedCount: { increment: 1 } },
          })
        : { count: 0 };
      if (count === 0) return this.refuse(context, INVALID_MESSAGE);
      const { id, label } = await tx.invitationCode.findUniqueOrThrow({
        where: { codeHash: codeHash! },
        select: { id: true, label: true },
      });
      return { via: 'code', invitationCodeId: id, label };
    }
    if (invitation.phone) {
      if (await this.hasAgencyInvitation(tx, invitation.phone)) return { via: 'agency' };
      return this.refuse(context, NO_AGENCY_INVITATION);
    }
    throw new InvitationError(INVITATION_REQUIRED, REQUIRED_MESSAGE);
  }

  // Même contrôle sans rien consommer : pour prévenir tôt, avant de demander le prénom et le nom.
  async check(invitation: Invitation, context: RequestContext): Promise<void> {
    if (!this.inviteOnly) return;
    await this.assertAttemptsLeft(context);
    if (invitation.code) {
      const codeHash = this.hashOf(invitation.code);
      const found = codeHash
        ? await this.prisma.invitationCode.findUnique({ where: { codeHash } })
        : null;
      if (!found || invitationStatus(found) !== 'ACTIVE') {
        await this.refuse(context, INVALID_MESSAGE);
      }
      return;
    }
    if (invitation.phone) {
      if (!(await this.hasAgencyInvitation(this.prisma, invitation.phone))) {
        await this.refuse(context, NO_AGENCY_INVITATION);
      }
      return;
    }
    throw new InvitationError(INVITATION_REQUIRED, REQUIRED_MESSAGE);
  }

  async create(adminId: string, input: CreateInvitationInput, context: RequestContext) {
    // 40 bits tirés au hasard : une collision est improbable, la contrainte d'unicité la refuserait.
    const { code, normalized } = generateInvitationCode();
    const invitation = await this.prisma.invitationCode.create({
      data: {
        label: input.label,
        codeHash: hashInvitationCode(this.secret, normalized),
        hint: normalized.slice(-4),
        maxUses: input.maxUses,
        expiresAt: input.expiresAt,
        createdById: adminId,
      },
    });
    await this.audit.record({
      action: 'admin.invitation.created',
      actorId: adminId,
      targetType: 'invitation_code',
      targetId: invitation.id,
      ...context,
      metadata: {
        label: invitation.label,
        maxUses: invitation.maxUses,
        expiresAt: invitation.expiresAt.toISOString(),
      },
    });
    return { ...toInvitationDto(invitation), code };
  }

  async list() {
    const invitations = await this.prisma.invitationCode.findMany({
      orderBy: { createdAt: 'desc' },
      take: BETA_POLICY.listLimit,
    });
    const now = new Date();
    return invitations.map((invitation) => toInvitationDto(invitation, now));
  }

  async detail(id: string) {
    const invitation = await this.prisma.invitationCode.findUnique({
      where: { id },
      include: {
        users: {
          select: { id: true, firstName: true, lastName: true, email: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!invitation) throw new NotFoundException('Invitation introuvable.');
    return {
      ...toInvitationDto(invitation),
      accounts: invitation.users.map((user) => ({
        ...user,
        createdAt: user.createdAt.toISOString(),
      })),
    };
  }

  async disable(adminId: string, id: string, context: RequestContext) {
    const invitation = await this.prisma.invitationCode.findUnique({ where: { id } });
    if (!invitation) throw new NotFoundException('Invitation introuvable.');
    if (invitation.disabledAt) return toInvitationDto(invitation);
    const disabled = await this.prisma.invitationCode.update({
      where: { id },
      data: { disabledAt: new Date() },
    });
    await this.audit.record({
      action: 'admin.invitation.disabled',
      actorId: adminId,
      targetType: 'invitation_code',
      targetId: id,
      ...context,
      metadata: { label: invitation.label, usedCount: invitation.usedCount },
    });
    return toInvitationDto(disabled);
  }

  private hashOf(code: string): string | null {
    const normalized = normalizeInvitationCode(code);
    return normalized ? hashInvitationCode(this.secret, normalized) : null;
  }

  private async hasAgencyInvitation(
    client: Prisma.TransactionClient,
    phone: string,
  ): Promise<boolean> {
    const now = new Date();
    const invitation = await client.agencyInvitation.findFirst({
      where: { phone, acceptedAt: null, declinedAt: null, revokedAt: null, expiresAt: { gt: now } },
      select: { id: true },
    });
    return invitation !== null;
  }

  private failureKey(context: RequestContext) {
    return context.ipAddress ? `beta:invitation:ip:${context.ipAddress}` : null;
  }

  private async assertAttemptsLeft(context: RequestContext): Promise<void> {
    const key = this.failureKey(context);
    if (!key) return;
    const { allowed, retryAfterSeconds } = await this.rateLimiter.isExhausted(
      key,
      BETA_POLICY.maxFailuresPerIpPerHour,
    );
    if (!allowed) {
      throw new HttpException(
        {
          message: `Trop de codes d'invitation refusés depuis cette connexion. Réessayez dans ${Math.ceil(retryAfterSeconds / 60)} min.`,
          code: INVITATION_INVALID,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async refuse(context: RequestContext, message: string): Promise<never> {
    const key = this.failureKey(context);
    if (key) await this.rateLimiter.consume(key, BETA_POLICY.maxFailuresPerIpPerHour, 3600);
    throw new InvitationError(INVITATION_INVALID, message);
  }
}
