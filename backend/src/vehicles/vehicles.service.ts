import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AgencyAccess, MANAGEMENT_ROLES } from '../agencies/agency-access.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CitiesService, toCityDto } from '../cities/cities.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import {
  AGENCY_NOT_VERIFIED,
  IDENTITY_NOT_VERIFIED,
  OWNER_ROLE_REQUIRED,
  VEHICLE_INCOMPLETE,
} from '../common/http/error-codes.js';
import { type City, Prisma, type Vehicle } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { VerificationService } from '../verification/verification.service.js';
import { photoSetProblem } from './photo-rules.js';
import { VehicleAccess } from './vehicle-access.service.js';
import { canTransition, needsNewDocuments } from './vehicle-status.js';
import type { CreateVehicle, SubmitVehicle, UpdateVehicle } from './vehicles.schemas.js';

type VehicleWithCount = Vehicle & {
  _count: { photos: number };
  city: Pick<City, 'id' | 'name' | 'slug'>;
};

const withPhotoCount = {
  _count: { select: { photos: true } },
  city: { select: { id: true, name: true, slug: true } },
} as const;

export const toVehicleDto = ({ _count, city, ...vehicle }: VehicleWithCount) => ({
  ...vehicle,
  city: toCityDto(city),
  photoCount: _count.photos,
});

type PriceFields = Pick<Vehicle, 'driverOption' | 'driverDailyPrice'>;

// Règle portant sur plusieurs champs, vérifiée sur l'annonce complète (création ou modification partielle).
function driverPriceProblem({ driverOption, driverDailyPrice }: PriceFields): string | null {
  if (driverOption === 'WITHOUT_DRIVER' && driverDailyPrice !== null) {
    return 'driverDailyPrice: sans objet pour un véhicule loué sans chauffeur';
  }
  if (driverOption !== 'WITHOUT_DRIVER' && driverDailyPrice === null) {
    return 'driverDailyPrice: indiquez le supplément chauffeur par jour';
  }
  return null;
}

function rentalDaysProblem(minRentalDays: number, maxRentalDays: number): string | null {
  return minRentalDays > maxRentalDays
    ? 'maxRentalDays: la durée maximale doit être au moins égale à la durée minimale'
    : null;
}

@Injectable()
export class VehiclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: VehicleAccess,
    private readonly cities: CitiesService,
    private readonly agencies: AgencyAccess,
    private readonly verification: VerificationService,
    private readonly audit: AuditService,
  ) {}

  async create(user: AuthenticatedUser, input: CreateVehicle, context: RequestContext) {
    const { agencyId, ...fields } = input;
    if (agencyId) {
      await this.agencies.require(agencyId, user.id, { roles: MANAGEMENT_ROLES, mutation: true });
    } else if (!user.roles.includes('OWNER')) {
      throw new ForbiddenException({
        message: 'Devenez propriétaire pour proposer un véhicule.',
        code: OWNER_ROLE_REQUIRED,
      });
    }
    const data = {
      ...fields,
      description: fields.description ?? null,
      weeklyDiscountPercent: fields.weeklyDiscountPercent ?? null,
      monthlyDiscountPercent: fields.monthlyDiscountPercent ?? null,
      dailyMileageLimitKm: fields.dailyMileageLimitKm ?? null,
      driverDailyPrice: fields.driverDailyPrice ?? null,
    };
    const problem =
      driverPriceProblem(data) ??
      rentalDaysProblem(data.minRentalDays ?? 1, data.maxRentalDays ?? 30);
    if (problem) throw new BadRequestException(problem);
    await this.cities.requireActive(data.cityId, 'BJ');

    const vehicle = await this.withPlateCheck(() =>
      this.prisma.vehicle.create({
        data: {
          ...data,
          agencyId: agencyId ?? null,
          ownerUserId: agencyId ? null : user.id,
          createdById: user.id,
        },
        include: withPhotoCount,
      }),
    );
    await this.audit.record({
      action: 'vehicle.created',
      actorId: user.id,
      targetType: 'vehicle',
      targetId: vehicle.id,
      ...context,
      metadata: { agencyId: vehicle.agencyId },
    });
    return toVehicleDto(vehicle);
  }

  async listMine(user: AuthenticatedUser) {
    const vehicles = await this.prisma.vehicle.findMany({
      where: { ownerUserId: user.id },
      orderBy: { createdAt: 'desc' },
      include: withPhotoCount,
    });
    return vehicles.map(toVehicleDto);
  }

  async listForAgency(user: AuthenticatedUser, agencyId: string) {
    await this.agencies.require(agencyId, user.id, { roles: MANAGEMENT_ROLES });
    const vehicles = await this.prisma.vehicle.findMany({
      where: { agencyId },
      orderBy: { createdAt: 'desc' },
      include: withPhotoCount,
    });
    return vehicles.map(toVehicleDto);
  }

  async get(user: AuthenticatedUser, vehicleId: string) {
    await this.access.requireManager(vehicleId, user.id);
    return toVehicleDto(
      await this.prisma.vehicle.findUniqueOrThrow({
        where: { id: vehicleId },
        include: withPhotoCount,
      }),
    );
  }

  async update(
    user: AuthenticatedUser,
    vehicleId: string,
    input: UpdateVehicle,
    context: RequestContext,
  ) {
    const current = await this.access.requireManager(vehicleId, user.id, { mutation: true });
    if (current.status === 'ARCHIVED') throw new ConflictException('Cette annonce est archivée.');

    const changed = (Object.keys(input) as (keyof UpdateVehicle)[]).filter(
      (field) => input[field] !== undefined && input[field] !== current[field],
    );
    const problem =
      driverPriceProblem({
        driverOption: input.driverOption ?? current.driverOption,
        driverDailyPrice:
          input.driverDailyPrice === undefined ? current.driverDailyPrice : input.driverDailyPrice,
      }) ??
      rentalDaysProblem(
        input.minRentalDays ?? current.minRentalDays,
        input.maxRentalDays ?? current.maxRentalDays,
      );
    if (problem) throw new BadRequestException(problem);
    if (input.cityId && input.cityId !== current.cityId) {
      await this.cities.requireActive(input.cityId, current.countryCode);
    }

    const backToDraft = needsNewDocuments(current.status, changed);
    if (backToDraft && current.suspendedByOperator) {
      throw new ConflictException(
        'Cette annonce est suspendue par Dohoun : sa plaque ne peut pas changer avant son rétablissement.',
      );
    }
    const vehicle = await this.withPlateCheck(() =>
      this.prisma.vehicle.update({
        where: { id: vehicleId },
        data: {
          ...input,
          ...(backToDraft ? { status: 'DRAFT', suspendedAt: null, suspensionReason: null } : {}),
        },
        include: withPhotoCount,
      }),
    );
    if (backToDraft) {
      await this.audit.record({
        action: 'vehicle.documents_required',
        actorId: user.id,
        targetType: 'vehicle',
        targetId: vehicle.id,
        ...context,
        metadata: { changed },
      });
    }
    return toVehicleDto(vehicle);
  }

  async submit(
    user: AuthenticatedUser,
    vehicleId: string,
    input: SubmitVehicle,
    context: RequestContext,
  ) {
    const vehicle = await this.access.requireManager(vehicleId, user.id, { mutation: true });
    if (vehicle.status !== 'DRAFT') {
      throw new ConflictException('Seul un brouillon peut être envoyé pour vérification.');
    }
    await this.checkPublisher(vehicle);
    const photos = await this.prisma.vehiclePhoto.findMany({
      where: { vehicleId },
      select: { view: true },
    });
    const problem = photoSetProblem(photos.map(({ view }) => view));
    if (problem) {
      throw new ForbiddenException({
        message: `Annonce incomplète : ${problem}.`,
        code: VEHICLE_INCOMPLETE,
      });
    }

    // L'annonce passe en vérification et son dossier est créé ensemble, ou pas du tout.
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.vehicle.updateMany({
        where: { id: vehicleId, status: 'DRAFT' },
        data: { status: 'IN_REVIEW' },
      });
      if (count === 0) {
        throw new ConflictException('Seul un brouillon peut être envoyé pour vérification.');
      }
      await this.verification.submit(
        user.id,
        {
          kind: 'VEHICLE',
          vehicleId,
          documents: input.documents,
          insuranceExpiresOn: new Date(input.insuranceExpiresOn),
          inspectionExpiresOn: new Date(input.inspectionExpiresOn),
        },
        context,
        tx,
      );
    });
    await this.audit.record({
      action: 'vehicle.submitted',
      actorId: user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ...context,
    });
    return this.get(user, vehicleId);
  }

  // Renouvellement des documents d'une annonce publiée ou suspendue : elle garde son statut pendant
  // l'examen, puis la décision la republie si elle était suspendue.
  async renewDocuments(
    user: AuthenticatedUser,
    vehicleId: string,
    input: SubmitVehicle,
    context: RequestContext,
  ) {
    const vehicle = await this.access.requireManager(vehicleId, user.id, { mutation: true });
    if (vehicle.suspendedByOperator) {
      throw new ConflictException(
        `Cette annonce est suspendue par Dohoun (« ${vehicle.suspensionReason} ») : seule l’équipe peut la rétablir.`,
      );
    }
    if (vehicle.status !== 'PUBLISHED' && vehicle.status !== 'SUSPENDED') {
      throw new ConflictException(
        'Seule une annonce publiée ou suspendue peut recevoir des documents à jour.',
      );
    }
    await this.checkPublisher(vehicle);
    await this.verification.submit(
      user.id,
      {
        kind: 'VEHICLE',
        vehicleId,
        documents: input.documents,
        insuranceExpiresOn: new Date(input.insuranceExpiresOn),
        inspectionExpiresOn: new Date(input.inspectionExpiresOn),
      },
      context,
    );
    return this.documents(user, vehicleId);
  }

  async documents(user: AuthenticatedUser, vehicleId: string) {
    await this.access.requireManager(vehicleId, user.id);
    const [current, pending] = await Promise.all([
      this.prisma.verificationRequest.findFirst({
        where: { vehicleId, kind: 'VEHICLE', status: 'APPROVED' },
        orderBy: { reviewedAt: 'desc' },
      }),
      this.prisma.verificationRequest.findFirst({
        where: { vehicleId, kind: 'VEHICLE', status: 'PENDING' },
        select: { id: true, submittedAt: true },
      }),
    ]);
    const day = (date: Date | null | undefined) => date?.toISOString().slice(0, 10) ?? null;
    return {
      insuranceExpiresOn: day(current?.insuranceExpiresOn),
      inspectionExpiresOn: day(current?.inspectionExpiresOn),
      approvedAt: current?.reviewedAt ?? null,
      pendingRequest: pending,
    };
  }

  async archive(user: AuthenticatedUser, vehicleId: string, context: RequestContext) {
    const vehicle = await this.access.requireManager(vehicleId, user.id, { mutation: true });
    if (!canTransition(vehicle.status, 'ARCHIVED')) {
      throw new ConflictException('Cette annonce est déjà archivée.');
    }
    await this.prisma.$transaction(async (tx) => {
      // Un dossier en attente n'a plus d'objet : il est clos, sans notification.
      await tx.verificationRequest.updateMany({
        where: { vehicleId, kind: 'VEHICLE', status: 'PENDING' },
        data: {
          status: 'REJECTED',
          reviewedAt: new Date(),
          rejectionReason: 'OTHER',
          reviewerNote: 'Annonce archivée par son gestionnaire.',
        },
      });
      await tx.vehicle.update({
        where: { id: vehicleId },
        data: {
          status: 'ARCHIVED',
          suspendedAt: null,
          suspensionReason: null,
          suspendedByOperator: false,
        },
      });
    });
    await this.audit.record({
      action: 'vehicle.archived',
      actorId: user.id,
      targetType: 'vehicle',
      targetId: vehicleId,
      ...context,
      metadata: { previousStatus: vehicle.status },
    });
    return this.get(user, vehicleId);
  }

  // Un véhicule ne part en vérification que si son propriétaire est lui-même vérifié.
  private async checkPublisher(vehicle: Vehicle) {
    if (vehicle.agencyId) {
      const agency = await this.prisma.agency.findUniqueOrThrow({
        where: { id: vehicle.agencyId },
        select: { status: true },
      });
      if (agency.status !== 'VERIFIED') {
        throw new ForbiddenException({
          message: 'L’agence doit être vérifiée avant de proposer ses véhicules.',
          code: AGENCY_NOT_VERIFIED,
        });
      }
    } else if (!(await this.verification.isPersonVerified(vehicle.ownerUserId!, 'IDENTITY'))) {
      throw new ForbiddenException({
        message: 'Faites vérifier votre pièce d’identité avant de proposer un véhicule.',
        code: IDENTITY_NOT_VERIFIED,
      });
    }
  }

  private async withPlateCheck<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(
          'registrationNumber: cette immatriculation est déjà proposée dans une autre annonce',
        );
      }
      throw error;
    }
  }
}
