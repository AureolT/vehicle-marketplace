import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import type { AgencyRole, Prisma } from '../generated/prisma/client.js';
import { PHONE_NOT_VERIFIED } from '../common/http/error-codes.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OtpService } from '../otp/otp.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateAgencyInput,
  OwnershipTransferInput,
  UpdateAgencyInput,
} from './agencies.schemas.js';
import {
  AGENCY_POLICY,
  AgencyAccess,
  ALL_ROLES,
  MANAGEMENT_ROLES,
  OWNER_ONLY,
} from './agency-access.service.js';
import { membershipSelect, toAgencyDto, toMemberDtos } from './agency.dto.js';
import { AgencyInvitationsService } from './agency-invitations.service.js';

const OWNER_CANNOT_LEAVE =
  'Le titulaire ne peut pas quitter l’agence : transférez d’abord la titularité.';
const VERIFY_PHONE = 'Vérifiez votre numéro de téléphone pour créer une agence.';

@Injectable()
export class AgenciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AgencyAccess,
    private readonly invitations: AgencyInvitationsService,
    private readonly otp: OtpService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async create(user: AuthenticatedUser, input: CreateAgencyInput, context: RequestContext) {
    if (!user.phoneVerified) {
      throw new ForbiddenException({ message: VERIFY_PHONE, code: PHONE_NOT_VERIFIED });
    }
    if (!input.selfManaged && input.managerPhone === user.phone) {
      throw new BadRequestException(
        'managerPhone: indiquez le numéro d’une autre personne, ou gérez vous-même l’agence',
      );
    }
    const created = await this.prisma.agency.count({ where: { createdById: user.id } });
    if (created >= AGENCY_POLICY.maxCreatedPerUser) {
      throw new UnprocessableEntityException(
        `Vous avez atteint le nombre maximal d’agences créées (${AGENCY_POLICY.maxCreatedPerUser}).`,
      );
    }

    const roles: AgencyRole[] = input.selfManaged ? ['OWNER', 'MANAGER'] : ['OWNER'];
    const agency = await this.prisma.agency.create({
      data: {
        name: input.name,
        phone: input.phone,
        email: input.email ?? null,
        city: input.city,
        createdById: user.id,
        members: { create: roles.map((role) => ({ userId: user.id, role })) },
      },
    });
    await this.audit.record({
      action: 'agency.created',
      actorId: user.id,
      targetType: 'agency',
      targetId: agency.id,
      ...context,
      metadata: { selfManaged: input.selfManaged, roles },
    });
    if (!input.selfManaged && input.managerPhone) {
      await this.invitations.send(
        user,
        agency,
        { phone: input.managerPhone, role: 'MANAGER' },
        context,
      );
    }
    return toAgencyDto(agency, roles);
  }

  async listMine(user: AuthenticatedUser) {
    const memberships = await this.prisma.agencyMember.findMany({
      where: { userId: user.id },
      orderBy: { joinedAt: 'asc' },
      select: { role: true, agency: true },
    });
    const byAgency = new Map<
      string,
      { agency: (typeof memberships)[number]['agency']; roles: AgencyRole[] }
    >();
    for (const { agency, role } of memberships) {
      const entry = byAgency.get(agency.id) ?? { agency, roles: [] };
      entry.roles.push(role);
      byAgency.set(agency.id, entry);
    }
    return [...byAgency.values()].map(({ agency, roles }) => toAgencyDto(agency, roles));
  }

  async get(user: AuthenticatedUser, agencyId: string) {
    const roles = await this.access.require(agencyId, user.id, { roles: ['OWNER', 'MANAGER'] });
    const agency = await this.prisma.agency.findUniqueOrThrow({ where: { id: agencyId } });
    return toAgencyDto(agency, roles);
  }

  async update(
    user: AuthenticatedUser,
    agencyId: string,
    input: UpdateAgencyInput,
    context: RequestContext,
  ) {
    const roles = await this.access.require(agencyId, user.id, { mutation: true });
    const agency = await this.prisma.agency.update({
      where: { id: agencyId },
      data: { name: input.name, phone: input.phone, email: input.email, city: input.city },
    });
    await this.audit.record({
      action: 'agency.updated',
      actorId: user.id,
      targetType: 'agency',
      targetId: agencyId,
      ...context,
      metadata: {
        fields: Object.entries(input)
          .filter(([, value]) => value !== undefined)
          .map(([key]) => key),
      },
    });
    return toAgencyDto(agency, roles);
  }

  async listMembers(user: AuthenticatedUser, agencyId: string) {
    await this.access.require(agencyId, user.id);
    const rows = await this.prisma.agencyMember.findMany({
      where: { agencyId },
      select: membershipSelect,
    });
    return toMemberDtos(rows);
  }

  async removeMember(
    user: AuthenticatedUser,
    agencyId: string,
    memberUserId: string,
    context: RequestContext,
  ): Promise<void> {
    const leaving = memberUserId === user.id;
    const myRoles = await this.access.require(
      agencyId,
      user.id,
      leaving ? { roles: ALL_ROLES } : { roles: MANAGEMENT_ROLES, mutation: true },
    );
    const outcome = await this.prisma.$transaction(async (tx) => {
      await this.lockAgency(tx, agencyId);
      const roles = await this.rolesOf(tx, agencyId, memberUserId);
      if (roles.length === 0) throw new NotFoundException('Membre introuvable.');
      if (!leaving && !myRoles.includes('OWNER') && roles.some((role) => role !== 'DRIVER')) {
        throw new ForbiddenException('Un gérant ne peut retirer que des chauffeurs.');
      }
      if (roles.includes('OWNER')) throw new UnprocessableEntityException(OWNER_CANNOT_LEAVE);
      await tx.agencyMember.deleteMany({ where: { agencyId, userId: memberUserId } });
      return roles.includes('DRIVER')
        ? this.releaseMissions(tx, agencyId, memberUserId, leaving)
        : { missionIds: [], notificationIds: [] };
    });
    await Promise.all(outcome.notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.audit.record({
      action: leaving ? 'agency.member.left' : 'agency.member.removed',
      actorId: user.id,
      targetType: 'agency',
      targetId: agencyId,
      ...context,
      metadata: { memberUserId, releasedMissions: outcome.missionIds },
    });
  }

  // Un chauffeur qui part perd ses missions à venir : le titulaire et les gérants doivent le remplacer.
  private async releaseMissions(
    tx: Prisma.TransactionClient,
    agencyId: string,
    driverId: string,
    leaving: boolean,
  ) {
    const missions = await tx.booking.findMany({
      where: { agencyId, driverId, status: { in: ['ACCEPTED', 'CONFIRMED'] } },
      orderBy: { startsOn: 'asc' },
      select: { id: true, reference: true },
    });
    if (missions.length === 0) return { missionIds: [], notificationIds: [] };
    await tx.booking.updateMany({
      where: { id: { in: missions.map(({ id }) => id) } },
      data: { driverId: null },
    });
    const driver = await tx.user.findUniqueOrThrow({
      where: { id: driverId },
      select: { firstName: true, lastName: true },
    });
    const managers = await tx.agencyMember.findMany({
      where: { agencyId, role: { in: MANAGEMENT_ROLES } },
      select: { userId: true },
    });
    const references = missions.map(({ reference }) => reference).join(', ');
    const notifications = await Promise.all(
      [...new Set(managers.map(({ userId }) => userId))].map((userId) =>
        this.notifications.record(
          {
            userId,
            type: 'AGENCY_DRIVER_LEFT',
            title: 'Chauffeur à remplacer',
            body: `${driver.firstName} ${driver.lastName} ${leaving ? 'a quitté l’agence' : 'a été retiré de l’agence'} : ${missions.length} mission${missions.length > 1 ? 's' : ''} à venir sans chauffeur (${references}). Affectez un autre chauffeur.`,
            link: `/compte/demandes/${missions[0]!.id}`,
          },
          tx,
        ),
      ),
    );
    return {
      missionIds: missions.map(({ id }) => id),
      notificationIds: notifications.map(({ id }) => id),
    };
  }

  async requestOwnershipTransferCode(
    user: AuthenticatedUser,
    agencyId: string,
    context: RequestContext,
  ): Promise<{ message: string }> {
    await this.access.require(agencyId, user.id, { roles: OWNER_ONLY, mutation: true });
    if (!user.phoneVerified) {
      throw new ForbiddenException({
        message: 'Vérifiez votre numéro de téléphone pour recevoir le code.',
        code: PHONE_NOT_VERIFIED,
      });
    }
    await this.otp.request({
      channel: 'SMS',
      recipient: user.phone as string,
      purpose: 'AGENCY_OWNERSHIP_TRANSFER',
      ipAddress: context.ipAddress,
      accountId: user.id,
    });
    return { message: `Code envoyé au ${user.phone}.` };
  }

  async transferOwnership(
    user: AuthenticatedUser,
    agencyId: string,
    { newOwnerId, code }: OwnershipTransferInput,
    context: RequestContext,
  ) {
    await this.access.require(agencyId, user.id, { roles: OWNER_ONLY, mutation: true });
    if (newOwnerId === user.id) {
      throw new BadRequestException('newOwnerId: choisissez un autre membre que vous-même');
    }
    await this.assertTransferable(this.prisma, agencyId, newOwnerId);
    await this.otp.verify({
      channel: 'SMS',
      recipient: user.phone ?? '',
      purpose: 'AGENCY_OWNERSHIP_TRANSFER',
      code,
    });

    await this.prisma.$transaction(async (tx) => {
      await this.lockAgency(tx, agencyId);
      const myRoles = await this.rolesOf(tx, agencyId, user.id);
      if (!myRoles.includes('OWNER')) {
        throw new ForbiddenException('Action réservée au titulaire de l’agence.');
      }
      await this.assertTransferable(tx, agencyId, newOwnerId);
      // L'ancien titulaire reste gérant : la gestion quotidienne de l'agence n'est pas interrompue.
      await tx.agencyMember.delete({
        where: { agencyId_userId_role: { agencyId, userId: user.id, role: 'OWNER' } },
      });
      await tx.agencyMember.createMany({
        data: [
          { agencyId, userId: user.id, role: 'MANAGER' },
          { agencyId, userId: newOwnerId, role: 'OWNER' },
        ],
        skipDuplicates: true,
      });
    });
    await this.audit.record({
      action: 'agency.ownership.transferred',
      actorId: user.id,
      targetType: 'agency',
      targetId: agencyId,
      ...context,
      metadata: { fromUserId: user.id, toUserId: newOwnerId },
    });
    const agency = await this.prisma.agency.findUniqueOrThrow({ where: { id: agencyId } });
    return toAgencyDto(agency, await this.rolesOf(this.prisma, agencyId, user.id));
  }

  private async assertTransferable(
    db: Prisma.TransactionClient,
    agencyId: string,
    newOwnerId: string,
  ): Promise<void> {
    const member = await db.agencyMember.findUnique({
      where: { agencyId_userId_role: { agencyId, userId: newOwnerId, role: 'MANAGER' } },
      select: { user: { select: { phoneVerifiedAt: true } } },
    });
    if (!member) {
      throw new UnprocessableEntityException(
        'La titularité ne peut être confiée qu’à un gérant de l’agence.',
      );
    }
    if (!member.user.phoneVerifiedAt) {
      throw new UnprocessableEntityException(
        'Ce gérant doit d’abord vérifier son numéro de téléphone.',
      );
    }
  }

  // Verrou sur l'agence : deux opérations concurrentes ne peuvent pas la laisser sans titulaire.
  private async lockAgency(tx: Prisma.TransactionClient, agencyId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM agencies WHERE id = ${agencyId}::uuid FOR UPDATE`;
  }

  private async rolesOf(
    db: Prisma.TransactionClient,
    agencyId: string,
    userId: string,
  ): Promise<AgencyRole[]> {
    const rows = await db.agencyMember.findMany({
      where: { agencyId, userId },
      select: { role: true },
    });
    return rows.map(({ role }) => role);
  }
}
