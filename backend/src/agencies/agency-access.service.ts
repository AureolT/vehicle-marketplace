import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AgencyRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const AGENCY_POLICY = {
  maxCreatedPerUser: 5,
  invitationTtlDays: 7,
  maxInvitationsPerAgencyPerDay: 20,
} as const;

interface AccessOptions {
  roles?: AgencyRole[];
  mutation?: boolean;
}

@Injectable()
export class AgencyAccess {
  constructor(private readonly prisma: PrismaService) {}

  // Un non-membre reçoit 404 : l'existence d'une agence n'est révélée qu'à ses membres.
  async require(
    agencyId: string,
    userId: string,
    { roles = ['MANAGER', 'STAFF'], mutation = false }: AccessOptions = {},
  ): Promise<AgencyRole> {
    const member = await this.prisma.agencyMember.findUnique({
      where: { agencyId_userId: { agencyId, userId } },
      select: { role: true, agency: { select: { status: true } } },
    });
    if (!member) throw new NotFoundException('Agence introuvable.');
    if (!roles.includes(member.role)) {
      throw new ForbiddenException('Action réservée au gérant de l’agence.');
    }
    if (mutation && member.agency.status === 'SUSPENDED') {
      throw new ForbiddenException('Cette agence est suspendue.');
    }
    return member.role;
  }
}
