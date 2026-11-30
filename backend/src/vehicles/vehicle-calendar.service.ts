import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { Prisma, type VehicleUnavailability } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { addDays, CALENDAR_POLICY, localToday, rentalDays, toDateOnly } from './rental-calendar.js';
import { VehicleAccess } from './vehicle-access.service.js';
import type { CalendarWindowQuery, CreateUnavailability } from './vehicle-calendar.schemas.js';

const OVERLAP_CONSTRAINT = 'vehicle_unavailabilities_no_overlap';

export const toUnavailabilityDto = (period: VehicleUnavailability) => ({
  id: period.id,
  startsOn: toDateOnly(period.startsOn),
  endsOn: toDateOnly(period.endsOn),
  note: period.note,
  bookingId: period.bookingId,
  createdAt: period.createdAt,
});

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

@Injectable()
export class VehicleCalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: VehicleAccess,
  ) {}

  async list(user: AuthenticatedUser, vehicleId: string, query: CalendarWindowQuery) {
    await this.access.requireManager(vehicleId, user.id);
    const { from, to } = this.window(query);
    const periods = await this.prisma.vehicleUnavailability.findMany({
      where: { vehicleId, endsOn: { gte: from }, startsOn: { lte: to } },
      orderBy: { startsOn: 'asc' },
    });
    return periods.map(toUnavailabilityDto);
  }

  async add(user: AuthenticatedUser, vehicleId: string, input: CreateUnavailability) {
    const vehicle = await this.access.requireManager(vehicleId, user.id, { mutation: true });
    if (vehicle.status === 'ARCHIVED') throw new ConflictException('Cette annonce est archivée.');
    const startsOn = day(input.startsOn);
    const endsOn = day(input.endsOn);
    if (endsOn < startsOn) throw new BadRequestException('endsOn: la fin précède le début');
    if (startsOn < localToday()) {
      throw new BadRequestException('startsOn: la période ne peut pas commencer dans le passé');
    }
    if (rentalDays(startsOn, endsOn) > CALENDAR_POLICY.maxUnavailabilityDays) {
      throw new BadRequestException(
        `endsOn: ${CALENDAR_POLICY.maxUnavailabilityDays} jours au plus par période`,
      );
    }
    try {
      const period = await this.prisma.vehicleUnavailability.create({
        data: { vehicleId, startsOn, endsOn, note: input.note || null, createdById: user.id },
      });
      return toUnavailabilityDto(period);
    } catch (error) {
      if (this.isOverlap(error)) {
        throw new ConflictException('Cette période chevauche une indisponibilité déjà prévue.');
      }
      throw error;
    }
  }

  async remove(user: AuthenticatedUser, vehicleId: string, periodId: string): Promise<void> {
    await this.access.requireManager(vehicleId, user.id, { mutation: true });
    const { count } = await this.prisma.vehicleUnavailability.deleteMany({
      where: { id: periodId, vehicleId, bookingId: null },
    });
    if (count > 0) return;
    const reserved = await this.prisma.vehicleUnavailability.count({
      where: { id: periodId, vehicleId },
    });
    if (reserved > 0) {
      throw new ConflictException(
        'Ces dates sont réservées : annulez la réservation pour les libérer.',
      );
    }
    throw new NotFoundException('Période introuvable.');
  }

  // Vue publique d'une annonce publiée : seules les dates bloquées sont montrées, jamais leur motif.
  async availability(vehicleId: string, query: CalendarWindowQuery) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, status: 'PUBLISHED' },
      select: { minRentalDays: true, maxRentalDays: true, noticeDays: true },
    });
    if (!vehicle) throw new NotFoundException('Annonce introuvable.');
    const { from, to } = this.window(query);
    const periods = await this.prisma.vehicleUnavailability.findMany({
      where: { vehicleId, endsOn: { gte: from }, startsOn: { lte: to } },
      orderBy: { startsOn: 'asc' },
      select: { startsOn: true, endsOn: true },
    });
    return {
      from: toDateOnly(from),
      to: toDateOnly(to),
      earliestStart: toDateOnly(addDays(localToday(), vehicle.noticeDays)),
      ...vehicle,
      unavailable: periods.map((period) => ({
        startsOn: toDateOnly(period.startsOn),
        endsOn: toDateOnly(period.endsOn),
      })),
    };
  }

  private window(query: CalendarWindowQuery) {
    const from = query.from ? day(query.from) : localToday();
    const to = query.to ? day(query.to) : addDays(from, 90);
    if (to < from) throw new BadRequestException('to: la fin précède le début');
    if (rentalDays(from, to) > CALENDAR_POLICY.maxWindowDays) {
      throw new BadRequestException(`to: ${CALENDAR_POLICY.maxWindowDays} jours au plus`);
    }
    return { from, to };
  }

  private isOverlap(error: unknown): boolean {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      return (
        JSON.stringify(error.meta ?? {}).includes(OVERLAP_CONSTRAINT) ||
        error.message.includes(OVERLAP_CONSTRAINT)
      );
    }
    return error instanceof Error && error.message.includes(OVERLAP_CONSTRAINT);
  }
}
