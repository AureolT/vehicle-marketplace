import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import {
  BOOKING_ALREADY_REQUESTED,
  BOOKING_DATES_UNAVAILABLE,
  BOOKING_PRICE_CHANGED,
  BOOKING_REQUIREMENTS_MISSING,
} from '../common/http/error-codes.js';
import type { Env } from '../config/env.schema.js';
import { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ListingsService,
  toPublicPhoto,
  toPublisher,
  VISIBLE,
} from '../vehicles/listings.service.js';
import { PricingError, quote } from '../vehicles/pricing.js';
import { rentalDays, rentalWindowProblem, toDateOnly } from '../vehicles/rental-calendar.js';
import { VerificationService } from '../verification/verification.service.js';
import { BookingCancellationService, toCancellationDto } from './booking-cancellation.service.js';
import { BookingExpiryScheduler } from './booking-expiry.scheduler.js';
import { BookingExpiryService } from './booking-expiry.service.js';
import { bookingManagers, deadlineFormat, period, shortName } from './booking-messages.js';
import {
  BOOKING_POLICY,
  departureOf,
  newBookingReference,
  responseDeadline,
} from './booking-rules.js';
import type {
  BookingEligibilityQuery,
  BookingListQuery,
  CreateBooking,
  RenterCancel,
} from './bookings.schemas.js';

type Requirement = 'PHONE' | 'IDENTITY' | 'DRIVER_LICENSE';

const REQUIREMENT_MESSAGES: Record<Requirement, string> = {
  PHONE: 'Vérifiez votre numéro de téléphone.',
  IDENTITY: 'Faites vérifier votre pièce d’identité.',
  DRIVER_LICENSE: 'Faites vérifier votre permis de conduire.',
};

const ONE_REQUEST_PER_RENTER = 'bookings_one_request_per_renter';
const REFERENCE_ATTEMPTS = 3;

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const vehicleForRequest = {
  id: true,
  ownerUserId: true,
  agencyId: true,
  make: true,
  model: true,
  currency: true,
  dailyPrice: true,
  weeklyDiscountPercent: true,
  monthlyDiscountPercent: true,
  depositAmount: true,
  dailyMileageLimitKm: true,
  driverOption: true,
  driverDailyPrice: true,
  minRentalDays: true,
  maxRentalDays: true,
  noticeDays: true,
} satisfies Prisma.VehicleSelect;

const bookingInclude = {
  vehicle: {
    select: {
      id: true,
      make: true,
      model: true,
      year: true,
      district: true,
      registrationNumber: true,
      city: { select: { name: true } },
      photos: { orderBy: { position: 'asc' }, take: 1, select: { id: true, view: true } },
    },
  },
  ownerUser: { select: { firstName: true, lastName: true, phone: true } },
  agency: { select: { name: true, phone: true } },
} satisfies Prisma.BookingInclude;

type BookingRow = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

// Plaque et numéro du loueur : donnés au locataire une fois la réservation payée (CU-RES-01).
const PAID_STATUSES: string[] = ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'];

export const toRenterBookingDto = (booking: BookingRow) => {
  const [cover] = booking.vehicle.photos;
  const paid = PAID_STATUSES.includes(booking.status);
  return {
    id: booking.id,
    reference: booking.reference,
    status: booking.status,
    vehicle: {
      id: booking.vehicle.id,
      make: booking.vehicle.make,
      model: booking.vehicle.model,
      year: booking.vehicle.year,
      city: booking.vehicle.city.name,
      district: booking.vehicle.district,
      registrationNumber: paid ? booking.vehicle.registrationNumber : null,
      coverPhoto: cover ? toPublicPhoto(cover) : null,
    },
    publisher: toPublisher({ agency: booking.agency, owner: booking.ownerUser }),
    contactPhone: paid ? (booking.agency?.phone ?? booking.ownerUser?.phone ?? null) : null,
    startsOn: toDateOnly(booking.startsOn),
    endsOn: toDateOnly(booking.endsOn),
    days: booking.days,
    withDriver: booking.withDriver,
    message: booking.message,
    price: {
      currency: booking.currency,
      dailyPrice: booking.dailyPrice,
      baseAmount: booking.baseAmount,
      discountPercent: booking.discountPercent,
      discountAmount: booking.discountAmount,
      driverDailyPrice: booking.driverDailyPrice,
      driverAmount: booking.driverAmount,
      totalAmount: booking.totalAmount,
      depositAmount: booking.depositAmount,
    },
    respondBy: booking.respondBy,
    payBy: booking.payBy,
    paidAt: booking.paidAt,
    declineReason: booking.declineReason,
    declineComment: booking.declineReason === 'RENTER_PROFILE' ? null : booking.declineComment,
    cancellation: toCancellationDto(booking),
    createdAt: booking.createdAt,
  };
};

export function violates(error: unknown, constraint: string): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return (
      JSON.stringify(error.meta ?? {}).includes(constraint) || error.message.includes(constraint)
    );
  }
  return error instanceof Error && error.message.includes(constraint);
}

const isReferenceCollision = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002' &&
  JSON.stringify(error.meta ?? {}).includes('reference');

@Injectable()
export class BookingsService {
  private readonly commissionRateBps: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly verification: VerificationService,
    private readonly listings: ListingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly expiries: BookingExpiryService,
    private readonly expiryScheduler: BookingExpiryScheduler,
    private readonly cancellations: BookingCancellationService,
    config: ConfigService<Env, true>,
  ) {
    this.commissionRateBps = config.get('BOOKING_COMMISSION_RATE_BPS', { infer: true });
  }

  async eligibility(user: AuthenticatedUser, { withDriver }: BookingEligibilityQuery) {
    const [identity, driverLicense] = await Promise.all([
      this.verification.personStatus(user.id, 'IDENTITY'),
      withDriver ? null : this.verification.personStatus(user.id, 'DRIVER_LICENSE'),
    ]);
    const missing: Requirement[] = [];
    if (!user.phoneVerified) missing.push('PHONE');
    if (identity.status !== 'VERIFIED') missing.push('IDENTITY');
    if (driverLicense && driverLicense.status !== 'VERIFIED') missing.push('DRIVER_LICENSE');
    return {
      eligible: missing.length === 0,
      phoneVerified: user.phoneVerified,
      identity: identity.status,
      driverLicense: driverLicense?.status ?? null,
      missing,
    };
  }

  async create(user: AuthenticatedUser, input: CreateBooking, context: RequestContext) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { ...VISIBLE, id: input.vehicleId },
      select: vehicleForRequest,
    });
    if (!vehicle) throw new NotFoundException('Ce véhicule n’est plus disponible.');
    if (await this.managesVehicle(user.id, vehicle)) {
      throw new ForbiddenException('Vous ne pouvez pas réserver votre propre véhicule.');
    }

    const { missing } = await this.eligibility(user, { withDriver: input.withDriver });
    if (missing.length > 0) {
      throw new ForbiddenException({
        message: missing.map((requirement) => REQUIREMENT_MESSAGES[requirement]),
        code: BOOKING_REQUIREMENTS_MISSING,
      });
    }

    const start = day(input.startsOn);
    const end = day(input.endsOn);
    const problem = rentalWindowProblem(vehicle, start, end);
    if (problem) throw new UnprocessableEntityException(`startsOn: ${problem}`);
    const now = new Date();
    const departure = departureOf(start);
    if (departure <= now) {
      throw new UnprocessableEntityException(
        'startsOn: la location ne peut plus commencer à cette date',
      );
    }

    const days = rentalDays(start, end);
    let price: ReturnType<typeof quote>;
    try {
      price = quote(vehicle, days, input.withDriver);
    } catch (error) {
      if (error instanceof PricingError) {
        throw new UnprocessableEntityException(`withDriver: ${error.message}`);
      }
      throw error;
    }
    if (price.totalAmount !== input.expectedTotalAmount) {
      throw new ConflictException({
        message:
          'Le prix de ces dates a changé : vérifiez le nouveau montant avant d’envoyer la demande.',
        code: BOOKING_PRICE_CHANGED,
      });
    }
    if (!(await this.listings.isFree(vehicle.id, { start, end }))) {
      throw new ConflictException({
        message: 'Ces dates ne sont plus disponibles pour ce véhicule.',
        code: BOOKING_DATES_UNAVAILABLE,
      });
    }

    const data = {
      vehicleId: vehicle.id,
      renterId: user.id,
      ownerUserId: vehicle.ownerUserId,
      agencyId: vehicle.agencyId,
      startsOn: start,
      endsOn: end,
      days,
      withDriver: input.withDriver,
      message: input.message ?? null,
      currency: vehicle.currency,
      dailyPrice: vehicle.dailyPrice,
      baseAmount: price.rentalAmount,
      discountPercent: price.discountPercent,
      discountAmount: price.discountAmount,
      driverDailyPrice: input.withDriver ? vehicle.driverDailyPrice : null,
      driverAmount: price.driverAmount,
      totalAmount: price.totalAmount,
      depositAmount: price.depositAmount,
      dailyMileageLimitKm: vehicle.dailyMileageLimitKm,
      commissionRateBps: this.commissionRateBps,
      respondBy: responseDeadline(now, departure),
    } satisfies Omit<Prisma.BookingUncheckedCreateInput, 'reference'>;

    // Les demandes du locataire dont le délai est passé ne comptent plus dans ses limites.
    await this.expiries.run(now, { renterId: user.id });
    const { booking, notificationIds } = await this.insert(user, vehicle, data);
    await this.expiryScheduler.schedule(booking.id, booking.respondBy);
    await Promise.all(notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.audit.record({
      action: 'booking.requested',
      actorId: user.id,
      targetType: 'booking',
      targetId: booking.id,
      ...context,
      metadata: {
        vehicleId: vehicle.id,
        startsOn: input.startsOn,
        endsOn: input.endsOn,
        withDriver: input.withDriver,
        totalAmount: price.totalAmount,
        depositAmount: price.depositAmount,
      },
    });
    return toRenterBookingDto(booking);
  }

  async listMine(userId: string, { limit, cursor }: BookingListQuery) {
    const rows = await this.prisma.booking.findMany({
      where: { renterId: userId, ...(cursor ? { id: { lt: cursor } } : {}) },
      orderBy: { id: 'desc' },
      take: limit + 1,
      include: bookingInclude,
    });
    const page = rows.slice(0, limit);
    return {
      data: page.map(toRenterBookingDto),
      nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async findMine(userId: string, bookingId: string) {
    return toRenterBookingDto(await this.mine(userId, bookingId));
  }

  async cancellationPreview(userId: string, bookingId: string) {
    return this.cancellations.preview(await this.mine(userId, bookingId), 'RENTER');
  }

  async cancel(
    user: AuthenticatedUser,
    bookingId: string,
    input: RenterCancel,
    context: RequestContext,
  ) {
    await this.mine(user.id, bookingId);
    await this.cancellations.cancel(
      { bookingId, by: 'RENTER', actorId: user.id, reason: input.reason, comment: input.comment },
      context,
    );
    return this.findMine(user.id, bookingId);
  }

  // Le locataire déclare que le véhicule ne lui a pas été remis (CU-EDL-01, variante D).
  async declareNotProvided(user: AuthenticatedUser, bookingId: string, context: RequestContext) {
    await this.mine(user.id, bookingId);
    await this.cancellations.cancel(
      {
        bookingId,
        by: 'OWNER',
        actorId: user.id,
        reason: 'VEHICLE_NOT_PROVIDED',
        notProvided: true,
      },
      context,
    );
    return this.findMine(user.id, bookingId);
  }

  private async mine(userId: string, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, renterId: userId },
      include: bookingInclude,
    });
    if (!booking) throw new NotFoundException('Réservation introuvable.');
    return booking;
  }

  private async managesVehicle(
    userId: string,
    vehicle: { ownerUserId: string | null; agencyId: string | null },
  ): Promise<boolean> {
    if (vehicle.ownerUserId === userId) return true;
    if (!vehicle.agencyId) return false;
    const memberships = await this.prisma.agencyMember.count({
      where: { agencyId: vehicle.agencyId, userId },
    });
    return memberships > 0;
  }

  private async insert(
    renter: AuthenticatedUser,
    vehicle: { make: string; model: string; ownerUserId: string | null; agencyId: string | null },
    data: Omit<Prisma.BookingUncheckedCreateInput, 'reference'>,
  ) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          // Verrou sur le compte du locataire : deux demandes simultanées ne dépassent pas la limite.
          await tx.$queryRaw`SELECT id FROM users WHERE id = ${renter.id}::uuid FOR UPDATE`;
          const pending = await tx.booking.count({
            where: { renterId: renter.id, status: 'PENDING' },
          });
          if (pending >= BOOKING_POLICY.maxPendingPerRenter) {
            throw new HttpException(
              `Vous avez déjà ${BOOKING_POLICY.maxPendingPerRenter} demandes en attente : attendez une réponse avant d’en envoyer une autre.`,
              HttpStatus.TOO_MANY_REQUESTS,
            );
          }
          const booking = await tx.booking.create({
            data: { ...data, reference: newBookingReference() },
            include: bookingInclude,
          });
          await tx.bookingEvent.create({
            data: { bookingId: booking.id, actorId: renter.id, toStatus: 'PENDING' },
          });
          const notifications = await Promise.all(
            (await bookingManagers(tx, vehicle)).map((userId) =>
              this.notifications.record(
                {
                  userId,
                  type: 'BOOKING_REQUESTED',
                  title: 'Nouvelle demande de réservation',
                  body: `${shortName(renter)} souhaite louer votre ${vehicle.make} ${vehicle.model} ${period(booking)} (${booking.days} jour${booking.days > 1 ? 's' : ''}). Répondez avant le ${deadlineFormat.format(booking.respondBy)}, sinon la demande expire.`,
                  link: `/compte/demandes/${booking.id}`,
                },
                tx,
              ),
            ),
          );
          return { booking, notificationIds: notifications.map(({ id }) => id) };
        });
      } catch (error) {
        if (violates(error, ONE_REQUEST_PER_RENTER)) {
          throw new ConflictException({
            message: 'Vous avez déjà une demande pour ce véhicule sur ces dates.',
            code: BOOKING_ALREADY_REQUESTED,
          });
        }
        if (isReferenceCollision(error) && attempt < REFERENCE_ATTEMPTS) continue;
        throw error;
      }
    }
  }
}
