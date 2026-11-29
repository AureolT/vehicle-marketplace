import { Injectable, NotFoundException } from '@nestjs/common';
import { AgencyAccess, MANAGEMENT_ROLES } from '../agencies/agency-access.service.js';
import type { Vehicle } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class VehicleAccess {
  constructor(
    private readonly prisma: PrismaService,
    private readonly agencies: AgencyAccess,
  ) {}

  // Gèrent une annonce : son propriétaire particulier, ou le titulaire et le gérant de l'agence.
  // Toute autre personne reçoit 404, comme si l'annonce n'existait pas.
  async requireManager(
    vehicleId: string,
    userId: string,
    { mutation = false }: { mutation?: boolean } = {},
  ): Promise<Vehicle> {
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!vehicle) throw new NotFoundException('Véhicule introuvable.');
    if (vehicle.agencyId) {
      await this.agencies.require(vehicle.agencyId, userId, { roles: MANAGEMENT_ROLES, mutation });
    } else if (vehicle.ownerUserId !== userId) {
      throw new NotFoundException('Véhicule introuvable.');
    }
    return vehicle;
  }
}
