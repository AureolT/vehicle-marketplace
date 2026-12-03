import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { localToday } from '../vehicles/rental-calendar.js';
import type { AdminVehicleQuery, SuspensionInput } from './admin-vehicles.schemas.js';

const PAGE_SIZE = 20;

const vehicleInclude = {
  owner: { select: { id: true, firstName: true, lastName: true, status: true } },
  agency: { select: { id: true, name: true, status: true } },
  city: { select: { name: true } },
  _count: { select: { bookings: true } },
} satisfies Prisma.VehicleInclude;
type VehicleRow = Prisma.VehicleGetPayload<{ include: typeof vehicleInclude }>;

const dayFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

// Annonces (CU-ADM-04, variante A) : recherche, suspension avec un motif visible du loueur, puis
// rétablissement. Les réservations déjà acceptées ne changent pas.
@Injectable()
export class AdminVehiclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async list(query: AdminVehicleQuery) {
    const search = query.search;
    const where: Prisma.VehicleWhereInput = {
      ...(query.status ? { status: query.status } : { status: { not: 'DRAFT' } }),
      ...(search
        ? {
            OR: [
              { make: { contains: search, mode: 'insensitive' } },
              { model: { contains: search, mode: 'insensitive' } },
              {
                registrationNumber: {
                  contains: search.toUpperCase().replace(/\s+/g, ' '),
                  mode: 'insensitive',
                },
              },
              { owner: { firstName: { contains: search, mode: 'insensitive' } } },
              { owner: { lastName: { contains: search, mode: 'insensitive' } } },
              { agency: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.vehicle.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: vehicleInclude,
      }),
      this.prisma.vehicle.count({ where }),
    ]);
    return { data: rows.map(toView), page: query.page, pageSize: PAGE_SIZE, total };
  }

  async suspend(
    admin: AuthenticatedUser,
    vehicleId: string,
    input: SuspensionInput,
    context: RequestContext,
  ) {
    const vehicle = await this.find(vehicleId);
    const notificationIds = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.vehicle.updateMany({
        where: { id: vehicleId, status: 'PUBLISHED' },
        data: {
          status: 'SUSPENDED',
          suspendedAt: new Date(),
          suspensionReason: input.reason,
          suspendedByOperator: true,
        },
      });
      if (count === 0)
        throw new ConflictException('Seule une annonce publiée peut être suspendue.');
      return this.notify(tx, vehicle, {
        type: 'VEHICLE_SUSPENDED',
        title: 'Annonce suspendue par Dohoun',
        body: `L’annonce de votre ${vehicle.make} ${vehicle.model} est suspendue par l’équipe de Dohoun : « ${input.reason} ». Elle n’apparaît plus dans la recherche ; les réservations déjà acceptées ne changent pas.`,
      });
    });
    await this.after(notificationIds, admin, 'admin.vehicle.suspended', vehicleId, context, {
      reason: input.reason,
    });
    return toView(await this.find(vehicleId));
  }

  // Rétablie et republiée, sauf si un document a expiré entre-temps : elle reste alors suspendue pour
  // ce motif, et le loueur peut envoyer des documents à jour.
  async reinstate(
    admin: AuthenticatedUser,
    vehicleId: string,
    input: SuspensionInput,
    context: RequestContext,
  ) {
    const vehicle = await this.find(vehicleId);
    if (vehicle.status !== 'SUSPENDED' || !vehicle.suspendedByOperator) {
      throw new ConflictException('Cette annonce n’est pas suspendue par l’équipe.');
    }
    const expired = await this.expiredDocument(vehicleId);
    const notificationIds = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.vehicle.updateMany({
        where: { id: vehicleId, status: 'SUSPENDED', suspendedByOperator: true },
        data: expired
          ? { suspendedByOperator: false, suspensionReason: expired, suspendedAt: new Date() }
          : {
              status: 'PUBLISHED',
              suspendedByOperator: false,
              suspendedAt: null,
              suspensionReason: null,
            },
      });
      if (count === 0) throw new ConflictException('Cette annonce a changé : rechargez la page.');
      return this.notify(tx, vehicle, {
        type: 'VEHICLE_REINSTATED',
        title: 'Annonce rétablie',
        body: expired
          ? `L’équipe de Dohoun a levé la suspension de votre ${vehicle.make} ${vehicle.model}, mais ${expired.toLowerCase()} : envoyez les documents à jour pour la republier.`
          : `L’annonce de votre ${vehicle.make} ${vehicle.model} est rétablie et de nouveau visible dans la recherche.`,
      });
    });
    await this.after(notificationIds, admin, 'admin.vehicle.reinstated', vehicleId, context, {
      reason: input.reason,
      republished: !expired,
    });
    return toView(await this.find(vehicleId));
  }

  private async expiredDocument(vehicleId: string): Promise<string | null> {
    const current = await this.prisma.verificationRequest.findFirst({
      where: { vehicleId, kind: 'VEHICLE', status: 'APPROVED' },
      orderBy: { reviewedAt: 'desc' },
    });
    const today = localToday();
    const parts = [
      current?.insuranceExpiresOn && current.insuranceExpiresOn < today
        ? `L’assurance a expiré le ${dayFormat.format(current.insuranceExpiresOn)}`
        : null,
      current?.inspectionExpiresOn && current.inspectionExpiresOn < today
        ? `La visite technique a expiré le ${dayFormat.format(current.inspectionExpiresOn)}`
        : null,
    ].filter(Boolean);
    return parts.length ? parts.join(' ; ') : null;
  }

  private async find(vehicleId: string) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: vehicleId },
      include: vehicleInclude,
    });
    if (!vehicle) throw new NotFoundException('Annonce introuvable.');
    return vehicle;
  }

  // Le propriétaire particulier, ou le titulaire et les gérants de l'agence.
  private async notify(
    tx: Prisma.TransactionClient,
    vehicle: VehicleRow,
    message: { type: 'VEHICLE_SUSPENDED' | 'VEHICLE_REINSTATED'; title: string; body: string },
  ): Promise<string[]> {
    const recipients = vehicle.ownerUserId
      ? [vehicle.ownerUserId]
      : (
          await tx.agencyMember.findMany({
            where: { agencyId: vehicle.agencyId!, role: { in: ['OWNER', 'MANAGER'] } },
            select: { userId: true },
          })
        ).map(({ userId }) => userId);
    const ids: string[] = [];
    for (const userId of new Set(recipients)) {
      const notification = await this.notifications.record(
        { userId, ...message, link: `/compte/vehicules/${vehicle.id}` },
        tx,
      );
      ids.push(notification.id);
    }
    return ids;
  }

  private async after(
    notificationIds: string[],
    admin: AuthenticatedUser,
    action: string,
    vehicleId: string,
    context: RequestContext,
    metadata: Prisma.InputJsonObject,
  ) {
    await Promise.all(notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.audit.record({
      action,
      actorId: admin.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ...context,
      metadata,
    });
  }
}

function toView(vehicle: VehicleRow) {
  return {
    id: vehicle.id,
    status: vehicle.status,
    make: vehicle.make,
    model: vehicle.model,
    year: vehicle.year,
    registrationNumber: vehicle.registrationNumber,
    city: vehicle.city.name,
    dailyPrice: vehicle.dailyPrice,
    publisher: vehicle.agency
      ? { kind: 'AGENCY' as const, id: vehicle.agency.id, name: vehicle.agency.name }
      : {
          kind: 'OWNER' as const,
          id: vehicle.owner!.id,
          name: `${vehicle.owner!.firstName} ${vehicle.owner!.lastName}`,
        },
    publishedAt: vehicle.publishedAt?.toISOString() ?? null,
    suspendedAt: vehicle.suspendedAt?.toISOString() ?? null,
    suspensionReason: vehicle.suspensionReason,
    suspendedByOperator: vehicle.suspendedByOperator,
    bookings: vehicle._count.bookings,
    updatedAt: vehicle.updatedAt.toISOString(),
  };
}
