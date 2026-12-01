import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import { PHONE_NOT_VERIFIED } from '../common/http/error-codes.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { type Agency, type AgencyInvitation, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import { SmsSender } from '../sms/sms-sender.js';
import type { Env } from '../config/env.schema.js';
import type { CreateInvitationInput } from './agencies.schemas.js';
import {
  AGENCY_POLICY,
  AgencyAccess,
  MANAGEMENT_ROLES,
  rolesToInvite,
} from './agency-access.service.js';
import { toAgencyDto } from './agency.dto.js';

const NOT_FOUND = 'Invitation introuvable ou expirée.';

const pendingWhere = (now: Date): Prisma.AgencyInvitationWhereInput => ({
  acceptedAt: null,
  declinedAt: null,
  revokedAt: null,
  expiresAt: { gt: now },
});

type InvitationWithAgency = AgencyInvitation & { agency: { id: string; name: string } };

@Injectable()
export class AgencyInvitationsService {
  private readonly invitationsUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AgencyAccess,
    private readonly sms: SmsSender,
    private readonly rateLimiter: RateLimiter,
    private readonly audit: AuditService,
    config: ConfigService<Env, true>,
  ) {
    this.invitationsUrl = `${config.get('FRONTEND_URL', { infer: true }).replace(/\/$/, '')}/compte/agences`;
  }

  async invite(
    user: AuthenticatedUser,
    agencyId: string,
    input: CreateInvitationInput,
    context: RequestContext,
  ) {
    await this.access.require(agencyId, user.id, {
      roles: rolesToInvite(input.role),
      mutation: true,
    });
    const agency = await this.prisma.agency.findUniqueOrThrow({ where: { id: agencyId } });
    return this.send(user, agency, input, context);
  }

  async send(
    user: AuthenticatedUser,
    agency: Agency,
    { phone, role }: CreateInvitationInput,
    context: RequestContext,
  ) {
    const agencyId = agency.id;
    const alreadyMember = await this.prisma.agencyMember.count({
      where: { agencyId, user: { phone } },
    });
    if (alreadyMember) throw new ConflictException('Cette personne est déjà membre de l’agence.');

    // Chaque invitation coûte un SMS : plafond par agence et par utilisateur (qui peut créer 5 agences).
    const perAgency = await this.rateLimiter.consume(
      `agency-invite:${agencyId}`,
      AGENCY_POLICY.maxInvitationsPerAgencyPerDay,
      24 * 3600,
    );
    const perUser = await this.rateLimiter.consume(
      `agency-invite:user:${user.id}`,
      AGENCY_POLICY.maxInvitationsPerUserPerDay,
      24 * 3600,
    );
    if (!perAgency.allowed || !perUser.allowed) {
      throw new HttpException(
        'Nombre maximal d’invitations atteint pour aujourd’hui.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const now = new Date();
    await this.prisma.agencyInvitation.updateMany({
      where: {
        agencyId,
        phone,
        acceptedAt: null,
        declinedAt: null,
        revokedAt: null,
        expiresAt: { lte: now },
      },
      data: { revokedAt: now },
    });

    let invitation: InvitationWithAgency;
    try {
      invitation = await this.prisma.agencyInvitation.create({
        data: {
          agencyId,
          phone,
          role,
          invitedById: user.id,
          expiresAt: new Date(now.getTime() + AGENCY_POLICY.invitationTtlDays * 24 * 3600 * 1000),
        },
        include: { agency: { select: { id: true, name: true } } },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Une invitation est déjà en attente pour ce numéro.');
      }
      throw error;
    }

    await this.sms.send(
      phone,
      `Dohoun : ${user.firstName} ${user.lastName} vous invite à rejoindre l'agence « ${invitation.agency.name} ». Répondez sur ${this.invitationsUrl} (compte avec ce numéro).`,
    );
    await this.audit.record({
      action: 'agency.member.invited',
      actorId: user.id,
      targetType: 'agency',
      targetId: agencyId,
      ...context,
      metadata: { invitationId: invitation.id, phone, role },
    });
    return (await this.withInviters([invitation]))[0];
  }

  async listForAgency(user: AuthenticatedUser, agencyId: string) {
    await this.access.require(agencyId, user.id, { roles: MANAGEMENT_ROLES });
    const invitations = await this.prisma.agencyInvitation.findMany({
      where: { agencyId, ...pendingWhere(new Date()) },
      orderBy: { createdAt: 'desc' },
      include: { agency: { select: { id: true, name: true } } },
    });
    return this.withInviters(invitations);
  }

  async revoke(
    user: AuthenticatedUser,
    agencyId: string,
    invitationId: string,
    context: RequestContext,
  ): Promise<void> {
    await this.access.require(agencyId, user.id, { roles: MANAGEMENT_ROLES, mutation: true });
    const pending = await this.prisma.agencyInvitation.findFirst({
      where: { id: invitationId, agencyId, ...pendingWhere(new Date()) },
      select: { role: true },
    });
    if (!pending) throw new NotFoundException(NOT_FOUND);
    await this.access.require(agencyId, user.id, { roles: rolesToInvite(pending.role) });
    const { count } = await this.prisma.agencyInvitation.updateMany({
      where: { id: invitationId, agencyId, ...pendingWhere(new Date()) },
      data: { revokedAt: new Date() },
    });
    if (count !== 1) throw new NotFoundException(NOT_FOUND);
    await this.audit.record({
      action: 'agency.invitation.revoked',
      actorId: user.id,
      targetType: 'agency',
      targetId: agencyId,
      ...context,
      metadata: { invitationId },
    });
  }

  async listMine(user: AuthenticatedUser) {
    const phone = assertPhoneVerified(user);
    const invitations = await this.prisma.agencyInvitation.findMany({
      where: { phone, ...pendingWhere(new Date()) },
      orderBy: { createdAt: 'desc' },
      include: { agency: { select: { id: true, name: true } } },
    });
    return this.withInviters(invitations);
  }

  async accept(user: AuthenticatedUser, invitationId: string, context: RequestContext) {
    const invitation = await this.findMine(user, invitationId);
    const agency = await this.prisma.agency.findUniqueOrThrow({
      where: { id: invitation.agencyId },
    });
    if (agency.status === 'SUSPENDED') throw new ForbiddenException('Cette agence est suspendue.');

    try {
      await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.agencyInvitation.updateMany({
          where: { id: invitationId, ...pendingWhere(new Date()) },
          data: { acceptedAt: new Date() },
        });
        if (count !== 1) throw new NotFoundException(NOT_FOUND);
        await tx.agencyMember.create({
          data: {
            agencyId: invitation.agencyId,
            userId: user.id,
            role: invitation.role,
            invitedById: invitation.invitedById,
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Vous êtes déjà membre de cette agence.');
      }
      throw error;
    }

    await this.audit.record({
      action: 'agency.invitation.accepted',
      actorId: user.id,
      targetType: 'agency',
      targetId: invitation.agencyId,
      ...context,
      metadata: { invitationId, role: invitation.role },
    });
    const roles = await this.prisma.agencyMember.findMany({
      where: { agencyId: invitation.agencyId, userId: user.id },
      select: { role: true },
    });
    return toAgencyDto(
      agency,
      roles.map(({ role }) => role),
    );
  }

  async decline(user: AuthenticatedUser, invitationId: string, context: RequestContext) {
    const invitation = await this.findMine(user, invitationId);
    const { count } = await this.prisma.agencyInvitation.updateMany({
      where: { id: invitationId, ...pendingWhere(new Date()) },
      data: { declinedAt: new Date() },
    });
    if (count !== 1) throw new NotFoundException(NOT_FOUND);
    await this.audit.record({
      action: 'agency.invitation.declined',
      actorId: user.id,
      targetType: 'agency',
      targetId: invitation.agencyId,
      ...context,
      metadata: { invitationId },
    });
  }

  private async findMine(user: AuthenticatedUser, invitationId: string) {
    const phone = assertPhoneVerified(user);
    const invitation = await this.prisma.agencyInvitation.findFirst({
      where: { id: invitationId, phone, ...pendingWhere(new Date()) },
    });
    if (!invitation) throw new NotFoundException(NOT_FOUND);
    return invitation;
  }

  private async withInviters(invitations: InvitationWithAgency[]) {
    const inviters = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(invitations.map((invitation) => invitation.invitedById))] } },
      select: { id: true, firstName: true, lastName: true },
    });
    const byId = new Map(inviters.map((inviter) => [inviter.id, inviter]));
    return invitations.map((invitation) => ({
      id: invitation.id,
      agency: invitation.agency,
      phone: invitation.phone,
      role: invitation.role,
      invitedBy: {
        firstName: byId.get(invitation.invitedById)?.firstName ?? '',
        lastName: byId.get(invitation.invitedById)?.lastName ?? '',
      },
      createdAt: invitation.createdAt,
      expiresAt: invitation.expiresAt,
    }));
  }
}

// Les invitations visent un numéro : sans vérification, un compte ayant saisi le numéro d'autrui
// pourrait rejoindre l'agence à sa place.
function assertPhoneVerified(user: AuthenticatedUser): string {
  if (!user.phoneVerified || !user.phone) {
    throw new ForbiddenException({
      message: 'Vérifiez votre numéro de téléphone pour gérer vos invitations.',
      code: PHONE_NOT_VERIFIED,
    });
  }
  return user.phone;
}
