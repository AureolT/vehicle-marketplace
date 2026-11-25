import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import type { Agency, AgencyRole, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateAgencyInput, UpdateAgencyInput } from './agencies.schemas.js';
import { AGENCY_POLICY, AgencyAccess } from './agency-access.service.js';

export const toAgencyDto = (agency: Agency, myRole: AgencyRole) => ({
  id: agency.id,
  name: agency.name,
  phone: agency.phone,
  email: agency.email,
  city: agency.city,
  countryCode: agency.countryCode,
  status: agency.status,
  myRole,
  createdAt: agency.createdAt,
});

const memberSelect = {
  role: true,
  joinedAt: true,
  user: { select: { id: true, firstName: true, lastName: true, phone: true } },
} as const;

const toMemberDto = (member: Prisma.AgencyMemberGetPayload<{ select: typeof memberSelect }>) => ({
  userId: member.user.id,
  firstName: member.user.firstName,
  lastName: member.user.lastName,
  phone: member.user.phone,
  role: member.role,
  joinedAt: member.joinedAt,
});

const LAST_MANAGER = 'L’agence doit garder au moins un gérant.';

@Injectable()
export class AgenciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AgencyAccess,
    private readonly audit: AuditService,
  ) {}

  async create(user: AuthenticatedUser, input: CreateAgencyInput, context: RequestContext) {
    const created = await this.prisma.agency.count({ where: { createdById: user.id } });
    if (created >= AGENCY_POLICY.maxCreatedPerUser) {
      throw new UnprocessableEntityException(
        `Vous avez atteint le nombre maximal d’agences créées (${AGENCY_POLICY.maxCreatedPerUser}).`,
      );
    }
    const agency = await this.prisma.agency.create({
      data: {
        name: input.name,
        phone: input.phone,
        email: input.email ?? null,
        city: input.city,
        createdById: user.id,
        members: { create: { userId: user.id, role: 'MANAGER' } },
      },
    });
    await this.audit.record({
      action: 'agency.created',
      actorId: user.id,
      targetType: 'agency',
      targetId: agency.id,
      ...context,
    });
    return toAgencyDto(agency, 'MANAGER');
  }

  async listMine(user: AuthenticatedUser) {
    const memberships = await this.prisma.agencyMember.findMany({
      where: { userId: user.id },
      orderBy: { joinedAt: 'asc' },
      select: { role: true, agency: true },
    });
    return memberships.map(({ agency, role }) => toAgencyDto(agency, role));
  }

  async get(user: AuthenticatedUser, agencyId: string) {
    const role = await this.access.require(agencyId, user.id);
    const agency = await this.prisma.agency.findUniqueOrThrow({ where: { id: agencyId } });
    return toAgencyDto(agency, role);
  }

  async update(
    user: AuthenticatedUser,
    agencyId: string,
    input: UpdateAgencyInput,
    context: RequestContext,
  ) {
    await this.access.require(agencyId, user.id, { roles: ['MANAGER'], mutation: true });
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
    return toAgencyDto(agency, 'MANAGER');
  }

  async listMembers(user: AuthenticatedUser, agencyId: string) {
    await this.access.require(agencyId, user.id);
    const members = await this.prisma.agencyMember.findMany({
      where: { agencyId },
      orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
      select: memberSelect,
    });
    return members.map(toMemberDto);
  }

  async updateMemberRole(
    user: AuthenticatedUser,
    agencyId: string,
    memberUserId: string,
    role: AgencyRole,
    context: RequestContext,
  ) {
    await this.access.require(agencyId, user.id, { roles: ['MANAGER'], mutation: true });
    const member = await this.prisma.$transaction(async (tx) => {
      await this.lockAgency(tx, agencyId);
      const current = await this.findMember(tx, agencyId, memberUserId);
      if (current.role === 'MANAGER' && role !== 'MANAGER') {
        await this.assertAnotherManager(tx, agencyId);
      }
      return tx.agencyMember.update({
        where: { agencyId_userId: { agencyId, userId: memberUserId } },
        data: { role },
        select: memberSelect,
      });
    });
    await this.audit.record({
      action: 'agency.member.role_changed',
      actorId: user.id,
      targetType: 'agency',
      targetId: agencyId,
      ...context,
      metadata: { memberUserId, role },
    });
    return toMemberDto(member);
  }

  async removeMember(
    user: AuthenticatedUser,
    agencyId: string,
    memberUserId: string,
    context: RequestContext,
  ): Promise<void> {
    const leaving = memberUserId === user.id;
    await this.access.require(
      agencyId,
      user.id,
      leaving ? {} : { roles: ['MANAGER'], mutation: true },
    );
    await this.prisma.$transaction(async (tx) => {
      await this.lockAgency(tx, agencyId);
      const current = await this.findMember(tx, agencyId, memberUserId);
      if (current.role === 'MANAGER') await this.assertAnotherManager(tx, agencyId);
      await tx.agencyMember.delete({
        where: { agencyId_userId: { agencyId, userId: memberUserId } },
      });
    });
    await this.audit.record({
      action: leaving ? 'agency.member.left' : 'agency.member.removed',
      actorId: user.id,
      targetType: 'agency',
      targetId: agencyId,
      ...context,
      metadata: { memberUserId },
    });
  }

  // Verrou sur l'agence : deux gérants qui se rétrogradent en même temps ne peuvent pas la laisser sans gérant.
  private async lockAgency(tx: Prisma.TransactionClient, agencyId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM agencies WHERE id = ${agencyId}::uuid FOR UPDATE`;
  }

  private async findMember(tx: Prisma.TransactionClient, agencyId: string, userId: string) {
    const member = await tx.agencyMember.findUnique({
      where: { agencyId_userId: { agencyId, userId } },
      select: { role: true },
    });
    if (!member) throw new NotFoundException('Membre introuvable.');
    return member;
  }

  private async assertAnotherManager(tx: Prisma.TransactionClient, agencyId: string) {
    const managers = await tx.agencyMember.count({ where: { agencyId, role: 'MANAGER' } });
    if (managers <= 1) throw new UnprocessableEntityException(LAST_MANAGER);
  }
}
