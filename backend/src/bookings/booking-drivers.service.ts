import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { DRIVER_UNAVAILABLE } from '../common/http/error-codes.js';
import type { Booking, Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { localToday, toDateOnly } from '../vehicles/rental-calendar.js';
import { VerificationService } from '../verification/verification.service.js';
import { MISSIONS_PAGE_SIZE, type MissionQuery } from './booking-drivers.schemas.js';
import { period, shortName } from './booking-messages.js';
import { departureOf } from './booking-rules.js';
import { violates } from './bookings.service.js';
import { ReceivedBookingsService } from './received-bookings.service.js';

const ACTIVE = ['ACCEPTED', 'CONFIRMED', 'IN_PROGRESS'] as const;
const PAID = ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'];

const missionInclude = {
  agency: { select: { name: true } },
  vehicle: {
    select: {
      make: true,
      model: true,
      year: true,
      color: true,
      registrationNumber: true,
      district: true,
      city: { select: { name: true } },
    },
  },
  renter: { select: { firstName: true, lastName: true, phone: true } },
} satisfies Prisma.BookingInclude;

type MissionRow = Prisma.BookingGetPayload<{ include: typeof missionInclude }>;

const toMissionDto = (booking: MissionRow) => {
  const paid = PAID.includes(booking.status);
  return {
    id: booking.id,
    reference: booking.reference,
    status: booking.status,
    agency: booking.agency!,
    vehicle: {
      make: booking.vehicle.make,
      model: booking.vehicle.model,
      year: booking.vehicle.year,
      color: booking.vehicle.color,
      registrationNumber: booking.vehicle.registrationNumber,
    },
    startsOn: toDateOnly(booking.startsOn),
    endsOn: toDateOnly(booking.endsOn),
    days: booking.days,
    pickup: { city: booking.vehicle.city.name, district: booking.vehicle.district },
    renter: {
      firstName: booking.renter.firstName,
      lastName:
        paid || !booking.renter.lastName
          ? booking.renter.lastName
          : `${booking.renter.lastName.charAt(0).toUpperCase()}.`,
      phone: paid ? booking.renter.phone : null,
    },
  };
};

@Injectable()
export class BookingDriversService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly received: ReceivedBookingsService,
    private readonly verification: VerificationService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async candidates(userId: string, bookingId: string) {
    const booking = await this.received.findManaged(userId, bookingId);
    if (!booking.agencyId || !booking.withDriver) {
      throw new ConflictException(
        'Cette réservation n’est pas une location avec chauffeur d’une agence.',
      );
    }
    const drivers = await this.prisma.agencyMember.findMany({
      where: { agencyId: booking.agencyId, role: 'DRIVER' },
      orderBy: { joinedAt: 'asc' },
      select: { user: { select: { id: true, firstName: true, lastName: true } } },
    });
    return Promise.all(
      drivers.map(async ({ user }) => {
        const [driverLicenseVerified, busy] = await Promise.all([
          this.verification.isPersonVerified(user.id, 'DRIVER_LICENSE'),
          this.prisma.booking.count({
            where: {
              driverId: user.id,
              id: { not: booking.id },
              status: { in: [...ACTIVE] },
              startsOn: { lte: booking.endsOn },
              endsOn: { gte: booking.startsOn },
            },
          }),
        ]);
        return {
          ...user,
          driverLicenseVerified,
          available: busy === 0,
          assigned: booking.driverId === user.id,
        };
      }),
    );
  }

  async assign(
    user: AuthenticatedUser,
    bookingId: string,
    driverId: string,
    context: RequestContext,
  ) {
    const booking = await this.received.findManaged(user.id, bookingId, { mutation: true });
    this.assertAssignable(booking, new Date());
    const isDriver = await this.prisma.agencyMember.count({
      where: { agencyId: booking.agencyId!, userId: driverId, role: 'DRIVER' },
    });
    if (isDriver === 0) {
      throw new UnprocessableEntityException('Cette personne n’est pas chauffeur de l’agence.');
    }
    if (!(await this.verification.isPersonVerified(driverId, 'DRIVER_LICENSE'))) {
      throw new UnprocessableEntityException('Le permis de ce chauffeur n’est pas vérifié.');
    }

    let outcome: { previousDriverId: string | null; notificationIds: string[] } | null;
    try {
      outcome = await this.prisma.$transaction(async (tx) => {
        const current = await this.lock(tx, bookingId);
        this.assertAssignable(current, new Date());
        if (current.driverId === driverId) return null;
        await tx.booking.update({ where: { id: bookingId }, data: { driverId } });
        const notificationIds = [
          await this.notify(tx, driverId, 'MISSION_ASSIGNED', current),
          ...(current.driverId
            ? [await this.notify(tx, current.driverId, 'MISSION_REMOVED', current)]
            : []),
        ];
        return { previousDriverId: current.driverId, notificationIds };
      });
    } catch (error) {
      if (violates(error, 'bookings_driver_no_overlap')) {
        throw new ConflictException({
          message: 'Ce chauffeur a déjà une mission sur ces dates.',
          code: DRIVER_UNAVAILABLE,
        });
      }
      throw error;
    }

    if (outcome) {
      await Promise.all(outcome.notificationIds.map((id) => this.notifications.scheduleEmail(id)));
      await this.audit.record({
        action: 'booking.driver_assigned',
        actorId: user.id,
        targetType: 'booking',
        targetId: bookingId,
        ...context,
        metadata: { driverId, previousDriverId: outcome.previousDriverId },
      });
    }
    return this.received.detail(user.id, bookingId);
  }

  async unassign(user: AuthenticatedUser, bookingId: string, context: RequestContext) {
    const booking = await this.received.findManaged(user.id, bookingId, { mutation: true });
    this.assertAssignable(booking, new Date());
    const outcome = await this.prisma.$transaction(async (tx) => {
      const current = await this.lock(tx, bookingId);
      this.assertAssignable(current, new Date());
      if (!current.driverId) {
        throw new ConflictException('Aucun chauffeur n’est affecté à cette réservation.');
      }
      await tx.booking.update({ where: { id: bookingId }, data: { driverId: null } });
      return {
        driverId: current.driverId,
        notificationId: await this.notify(tx, current.driverId, 'MISSION_REMOVED', current),
      };
    });
    await this.notifications.scheduleEmail(outcome.notificationId);
    await this.audit.record({
      action: 'booking.driver_unassigned',
      actorId: user.id,
      targetType: 'booking',
      targetId: bookingId,
      ...context,
      metadata: { driverId: outcome.driverId },
    });
    return this.received.detail(user.id, bookingId);
  }

  async missions(driverId: string, query: MissionQuery) {
    const today = localToday();
    const where: Prisma.BookingWhereInput = {
      driverId,
      status: { in: ['ACCEPTED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED'] },
      endsOn: query.period === 'upcoming' ? { gte: today } : { lt: today },
    };
    const [rows, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        orderBy:
          query.period === 'upcoming'
            ? [{ startsOn: 'asc' }, { id: 'asc' }]
            : [{ startsOn: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * MISSIONS_PAGE_SIZE,
        take: MISSIONS_PAGE_SIZE,
        include: missionInclude,
      }),
      this.prisma.booking.count({ where }),
    ]);
    return { data: rows.map(toMissionDto), page: query.page, pageSize: MISSIONS_PAGE_SIZE, total };
  }

  async mission(driverId: string, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: {
        id: bookingId,
        driverId,
        status: { in: ['ACCEPTED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED'] },
      },
      include: missionInclude,
    });
    if (!booking) throw new NotFoundException('Mission introuvable.');
    return toMissionDto(booking);
  }

  private async lock(tx: Prisma.TransactionClient, bookingId: string) {
    await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
    return tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: {
        vehicle: {
          select: { make: true, model: true, district: true, city: { select: { name: true } } },
        },
        renter: { select: { firstName: true, lastName: true } },
      },
    });
  }

  private assertAssignable(booking: Booking, now: Date): void {
    if (!booking.agencyId || !booking.withDriver) {
      throw new ConflictException(
        'Cette réservation n’est pas une location avec chauffeur d’une agence.',
      );
    }
    if (booking.status === 'PENDING') {
      throw new ConflictException('Acceptez d’abord la demande pour affecter un chauffeur.');
    }
    if (booking.status !== 'ACCEPTED' && booking.status !== 'CONFIRMED') {
      throw new ConflictException('Cette réservation n’est plus active.');
    }
    if (now >= departureOf(booking.startsOn)) {
      throw new ConflictException('Le départ est passé : le chauffeur ne peut plus être changé.');
    }
  }

  private async notify(
    tx: Prisma.TransactionClient,
    userId: string,
    type: 'MISSION_ASSIGNED' | 'MISSION_REMOVED',
    booking: Awaited<ReturnType<BookingDriversService['lock']>>,
  ): Promise<string> {
    const vehicle = `${booking.vehicle.make} ${booking.vehicle.model}`;
    const notification = await this.notifications.record(
      type === 'MISSION_ASSIGNED'
        ? {
            userId,
            type,
            title: 'Nouvelle mission',
            body: `Vous conduisez la ${vehicle} pour ${shortName(booking.renter)} ${period(booking)}. Remise à ${booking.vehicle.district}, ${booking.vehicle.city.name}.`,
            link: `/compte/missions/${booking.id}`,
          }
        : {
            userId,
            type,
            title: 'Mission retirée',
            body: `Vous n’êtes plus affecté à la location ${booking.reference} de la ${vehicle} ${period(booking)}.`,
            link: '/compte/missions',
          },
      tx,
    );
    return notification.id;
  }
}
