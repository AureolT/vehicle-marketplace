import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AgencyRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const AGENCY_POLICY = {
  maxCreatedPerUser: 5,
  invitationTtlDays: 7,
  maxInvitationsPerAgencyPerDay: 20,
  maxInvitationsPerUserPerDay: 30,
} as const;

export const MANAGEMENT_ROLES: AgencyRole[] = ['OWNER', 'MANAGER'];
export const OWNER_ONLY: AgencyRole[] = ['OWNER'];
export const ALL_ROLES: AgencyRole[] = ['OWNER', 'MANAGER', 'DRIVER'];

// Le titulaire nomme les gérants ; le titulaire et les gérants gèrent les chauffeurs.
export const rolesToInvite = (role: AgencyRole): AgencyRole[] =>
  role === 'DRIVER' ? MANAGEMENT_ROLES : OWNER_ONLY;

const ROLE_ORDER: Record<AgencyRole, number> = { OWNER: 0, MANAGER: 1, DRIVER: 2 };
export const sortRoles = (roles: AgencyRole[]) =>
  [...new Set(roles)].sort((a, b) => ROLE_ORDER[a] - ROLE_ORDER[b]);

interface AccessOptions {
  roles?: AgencyRole[];
  mutation?: boolean;
}

@Injectable()
export class AgencyAccess {
  constructor(private readonly prisma: PrismaService) {}

  // Un non-membre reçoit 404 : l'existence d'une agence n'est révélée qu'à ses membres.
  // Le titulaire garde tous les droits de gestion, même quand un gérant est en place.
  async require(
    agencyId: string,
    userId: string,
    { roles = MANAGEMENT_ROLES, mutation = false }: AccessOptions = {},
  ): Promise<AgencyRole[]> {
    const memberships = await this.prisma.agencyMember.findMany({
      where: { agencyId, userId },
      select: { role: true, agency: { select: { status: true } } },
    });
    if (memberships.length === 0) throw new NotFoundException('Agence introuvable.');
    const myRoles = memberships.map(({ role }) => role);
    if (!myRoles.some((role) => roles.includes(role))) {
      throw new ForbiddenException(
        roles.length === 1 && roles[0] === 'OWNER'
          ? 'Action réservée au titulaire de l’agence.'
          : 'Action réservée aux gestionnaires de l’agence.',
      );
    }
    if (mutation && memberships[0]?.agency.status === 'SUSPENDED') {
      throw new ForbiddenException('Cette agence est suspendue.');
    }
    return sortRoles(myRoles);
  }
}
