import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AgencyAccess, MANAGEMENT_ROLES } from '../agencies/agency-access.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { BOOKING_DATES_UNAVAILABLE } from '../common/http/error-codes.js';
import type { Booking, BookingDeclineReason, Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ListingsService, toPublisher, VISIBLE } from '../vehicles/listings.service.js';
import { toDateOnly } from '../vehicles/rental-calendar.js';
import { VerificationService } from '../verification/verification.service.js';
import { commissionOf, departureOf, paymentDeadline } from './booking-rules.js';
import type { OwnerCancel } from './bookings.schemas.js';
import { violates } from './bookings.service.js';
import { BookingCancellationService, toCancellationDto } from './booking-cancellation.service.js';
import { BookingExpiryScheduler } from './booking-expiry.scheduler.js';
import { deadlineFormat, period } from './booking-messages.js';
import {
  type DeclineBooking,
  RECEIVED_BOOKINGS_PAGE_SIZE,
  type ReceivedBookingQuery,
} from './received-bookings.schemas.js';

const DATE_LOCKS = ['vehicle_unavailabilities_no_overlap', 'bookings_no_overlap'];

const PAID_STATUSES: string[] = ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'];

const DECLINE_LABELS: Record<BookingDeclineReason, string> = {
  VEHICLE_UNAVAILABLE: 'véhicule indisponible',
  RENTER_PROFILE: 'profil du locataire non adapté',
  OTHER: 'autre motif',
};

const receivedInclude = {
  vehicle: { select: { id: true, make: true, model: true, year: true } },
  agency: { select: { id: true, name: true } },
  ownerUser: { select: { firstName: true, lastName: true } },
  driver: { select: { id: true, firstName: true, lastName: true } },
  renter: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      createdAt: true,
      phone: true,
      phoneVerifiedAt: true,
    },
  },
} satisfies Prisma.BookingInclude;

export type ReceivedRow = Prisma.BookingGetPayload<{ include: typeof receivedInclude }>;

const toSummary = (booking: ReceivedRow) => ({
  id: booking.id,
  reference: booking.reference,
  status: booking.status,
  vehicle: booking.vehicle,
  agency: booking.agency,
  renter: { firstName: booking.renter.firstName, lastName: booking.renter.lastName },
  startsOn: toDateOnly(booking.startsOn),
  endsOn: toDateOnly(booking.endsOn),
  days: booking.days,
  withDriver: booking.withDriver,
  driver: booking.driver,
  totalAmount: booking.totalAmount,
  respondBy: booking.respondBy,
  payBy: booking.payBy,
  createdAt: booking.createdAt,
});

@Injectable()
export class ReceivedBookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly agencies: AgencyAccess,
    private readonly verification: VerificationService,
    private readonly listings: ListingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly expiryScheduler: BookingExpiryScheduler,
    private readonly cancellations: BookingCancellationService,
  ) {}

  async list(userId: string, query: ReceivedBookingQuery) {
    const where: Prisma.BookingWhereInput = {
      ...(await this.scope(userId, query.agencyId)),
      ...(query.status ? { status: query.status } : {}),
    };
    const orderBy: Prisma.BookingOrderByWithRelationInput[] =
      query.status === 'PENDING' ? [{ respondBy: 'asc' }, { id: 'asc' }] : [{ id: 'desc' }];
    const [rows, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        orderBy,
        skip: (query.page - 1) * RECEIVED_BOOKINGS_PAGE_SIZE,
        take: RECEIVED_BOOKINGS_PAGE_SIZE,
        include: receivedInclude,
      }),
      this.prisma.booking.count({ where }),
    ]);
    return {
      data: rows.map(toSummary),
      page: query.page,
      pageSize: RECEIVED_BOOKINGS_PAGE_SIZE,
      total,
    };
  }

  async detail(userId: string, bookingId: string) {
    const booking = await this.findManaged(userId, bookingId);
    const [identityVerified, driverLicenseVerified, completedRentals, available] =
      await Promise.all([
        this.verification.isPersonVerified(booking.renterId, 'IDENTITY'),
        this.verification.isPersonVerified(booking.renterId, 'DRIVER_LICENSE'),
        this.prisma.booking.count({ where: { renterId: booking.renterId, status: 'COMPLETED' } }),
        booking.status === 'PENDING'
          ? this.listings.isFree(booking.vehicleId, {
              start: booking.startsOn,
              end: booking.endsOn,
            })
          : null,
      ]);
    const commissionAmount = commissionOf(booking.totalAmount, booking.commissionRateBps);
    return {
      ...toSummary(booking),
      renter: {
        firstName: booking.renter.firstName,
        lastName: booking.renter.lastName,
        memberSince: booking.renter.createdAt,
        phoneVerified: booking.renter.phoneVerifiedAt !== null,
        // Le numéro du locataire n'est donné qu'une fois la réservation payée (CU-RES-02).
        phone: PAID_STATUSES.includes(booking.status) ? booking.renter.phone : null,
        identityVerified,
        driverLicenseVerified,
        completedRentals,
      },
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
        commissionRateBps: booking.commissionRateBps,
        commissionAmount,
        payoutAmount: booking.totalAmount - commissionAmount,
      },
      respondedAt: booking.respondedAt,
      declineReason: booking.declineReason,
      declineComment: booking.declineComment,
      cancellation: toCancellationDto(booking) && {
        ...toCancellationDto(booking)!,
        retainedCommissionAmount: booking.retainedCommissionAmount ?? 0,
        payoutAmount: (booking.retainedAmount ?? 0) - (booking.retainedCommissionAmount ?? 0),
      },
      available,
    };
  }

  async accept(user: AuthenticatedUser, bookingId: string, context: RequestContext) {
    const booking = await this.findManaged(user.id, bookingId, { mutation: true });
    const now = new Date();
    let outcome: { notificationIds: string[]; declinedIds: string[]; payBy: Date };
    try {
      outcome = await this.prisma.$transaction(async (tx) => {
        // Un seul accord à la fois par véhicule : les réponses simultanées s'attendent.
        await tx.$queryRaw`SELECT id FROM vehicles WHERE id = ${booking.vehicleId}::uuid FOR UPDATE`;
        const current = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
        this.assertAnswerable(current, now);
        if ((await tx.vehicle.count({ where: { ...VISIBLE, id: current.vehicleId } })) === 0) {
          throw new ConflictException(
            'L’annonce n’est plus en ligne : la demande ne peut pas être acceptée.',
          );
        }
        const payBy = paymentDeadline(now, departureOf(current.startsOn));
        // Conditionnel : un retrait du locataire ou une expiration enregistrés entre-temps l'emportent.
        const { count } = await tx.booking.updateMany({
          where: { id: bookingId, status: 'PENDING', respondBy: { gt: now } },
          data: { status: 'ACCEPTED', respondedAt: now, respondedById: user.id, payBy },
        });
        if (count === 0) {
          this.assertAnswerable(
            await tx.booking.findUniqueOrThrow({ where: { id: bookingId } }),
            now,
          );
        }
        await tx.vehicleUnavailability.create({
          data: {
            vehicleId: current.vehicleId,
            startsOn: current.startsOn,
            endsOn: current.endsOn,
            bookingId,
            createdById: user.id,
          },
        });

        const overlapping = await tx.booking.findMany({
          where: {
            vehicleId: current.vehicleId,
            status: 'PENDING',
            id: { not: bookingId },
            startsOn: { lte: current.endsOn },
            endsOn: { gte: current.startsOn },
          },
          select: { id: true, renterId: true, startsOn: true, endsOn: true },
        });
        if (overlapping.length > 0) {
          await tx.booking.updateMany({
            where: { id: { in: overlapping.map(({ id }) => id) }, status: 'PENDING' },
            data: { status: 'DECLINED', declineReason: 'VEHICLE_UNAVAILABLE', respondedAt: now },
          });
        }
        await tx.bookingEvent.createMany({
          data: [
            { bookingId, actorId: user.id, fromStatus: 'PENDING', toStatus: 'ACCEPTED' },
            ...overlapping.map(({ id }) => ({
              bookingId: id,
              actorId: null,
              fromStatus: 'PENDING' as const,
              toStatus: 'DECLINED' as const,
            })),
          ],
        });

        const publisher = toPublisher({
          agency: booking.agency,
          owner: booking.ownerUser,
        }).displayName;
        const vehicleName = `${booking.vehicle.make} ${booking.vehicle.model}`;
        const notifications = await Promise.all([
          this.notifications.record(
            {
              userId: current.renterId,
              type: 'BOOKING_ACCEPTED',
              title: 'Demande acceptée',
              body: `${publisher} accepte votre demande pour la ${vehicleName} ${period(current)}. Payez avant le ${deadlineFormat.format(payBy)} pour confirmer la réservation, sinon elle expire.`,
              link: `/compte/reservations/${bookingId}`,
            },
            tx,
          ),
          ...overlapping.map((declined) =>
            this.notifications.record(
              {
                userId: declined.renterId,
                type: 'BOOKING_DECLINED',
                title: 'Demande refusée',
                body: `${publisher} ne peut pas vous louer la ${vehicleName} ${period(declined)}. Motif : ${DECLINE_LABELS.VEHICLE_UNAVAILABLE}. Aucun montant n’a été prélevé.`,
                link: `/compte/reservations/${declined.id}`,
              },
              tx,
            ),
          ),
        ]);
        return {
          notificationIds: notifications.map(({ id }) => id),
          declinedIds: overlapping.map(({ id }) => id),
          payBy,
        };
      });
    } catch (error) {
      if (DATE_LOCKS.some((constraint) => violates(error, constraint))) {
        throw new ConflictException({
          message: 'Ces dates ne sont plus libres : la demande ne peut pas être acceptée.',
          code: BOOKING_DATES_UNAVAILABLE,
        });
      }
      throw error;
    }

    await this.expiryScheduler.schedule(bookingId, outcome.payBy);
    await Promise.all(outcome.notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.audit.record({
      action: 'booking.accepted',
      actorId: user.id,
      targetType: 'booking',
      targetId: bookingId,
      ...context,
      metadata: { autoDeclined: outcome.declinedIds },
    });
    for (const declinedId of outcome.declinedIds) {
      await this.audit.record({
        action: 'booking.auto_declined',
        targetType: 'booking',
        targetId: declinedId,
        metadata: { acceptedBookingId: bookingId },
      });
    }
    return this.detail(user.id, bookingId);
  }

  async decline(
    user: AuthenticatedUser,
    bookingId: string,
    input: DeclineBooking,
    context: RequestContext,
  ) {
    const booking = await this.findManaged(user.id, bookingId, { mutation: true });
    const now = new Date();
    const notificationId = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.booking.updateMany({
        where: { id: bookingId, status: 'PENDING', respondBy: { gt: now } },
        data: {
          status: 'DECLINED',
          declineReason: input.reason,
          declineComment: input.comment ?? null,
          respondedAt: now,
          respondedById: user.id,
        },
      });
      if (count === 0) {
        this.assertAnswerable(
          await tx.booking.findUniqueOrThrow({ where: { id: bookingId } }),
          now,
        );
      }
      await tx.bookingEvent.create({
        data: { bookingId, actorId: user.id, fromStatus: 'PENDING', toStatus: 'DECLINED' },
      });
      const publisher = toPublisher({
        agency: booking.agency,
        owner: booking.ownerUser,
      }).displayName;
      const comment =
        input.comment && input.reason !== 'RENTER_PROFILE' ? ` « ${input.comment} »` : '';
      const notification = await this.notifications.record(
        {
          userId: booking.renterId,
          type: 'BOOKING_DECLINED',
          title: 'Demande refusée',
          body: `${publisher} ne peut pas vous louer la ${booking.vehicle.make} ${booking.vehicle.model} ${period(booking)}. Motif : ${DECLINE_LABELS[input.reason]}.${comment} Aucun montant n’a été prélevé.`,
          link: `/compte/reservations/${bookingId}`,
        },
        tx,
      );
      return notification.id;
    });

    await this.notifications.scheduleEmail(notificationId);
    await this.audit.record({
      action: 'booking.declined',
      actorId: user.id,
      targetType: 'booking',
      targetId: bookingId,
      ...context,
      metadata: { reason: input.reason },
    });
    return this.detail(user.id, bookingId);
  }

  async cancel(
    user: AuthenticatedUser,
    bookingId: string,
    input: OwnerCancel,
    context: RequestContext,
  ) {
    await this.findManaged(user.id, bookingId, { mutation: true });
    await this.cancellations.cancel(
      { bookingId, by: 'OWNER', actorId: user.id, reason: input.reason, comment: input.comment },
      context,
    );
    return this.detail(user.id, bookingId);
  }

  // Demandes visibles : véhicules du compte, et ceux des agences dont il est titulaire ou gérant.
  private async scope(userId: string, agencyId?: string): Promise<Prisma.BookingWhereInput> {
    const memberships = await this.prisma.agencyMember.findMany({
      where: { userId, role: { in: MANAGEMENT_ROLES } },
      select: { agencyId: true },
    });
    const agencyIds = [...new Set(memberships.map((membership) => membership.agencyId))];
    if (agencyId) {
      if (!agencyIds.includes(agencyId)) throw new NotFoundException('Agence introuvable.');
      return { agencyId };
    }
    return { OR: [{ ownerUserId: userId }, { agencyId: { in: agencyIds } }] };
  }

  async findManaged(
    userId: string,
    bookingId: string,
    { mutation = false }: { mutation?: boolean } = {},
  ): Promise<ReceivedRow> {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, ...(await this.scope(userId)) },
      include: receivedInclude,
    });
    if (!booking) throw new NotFoundException('Demande introuvable.');
    if (mutation && booking.agencyId) {
      await this.agencies.require(booking.agencyId, userId, { mutation: true });
    }
    return booking;
  }

  private assertAnswerable(booking: Booking, now: Date): void {
    if (booking.status === 'PENDING' && booking.respondBy > now) return;
    if (booking.status === 'PENDING' || booking.status === 'EXPIRED') {
      throw new ConflictException('Cette demande a expiré.');
    }
    if (booking.status === 'CANCELLED') {
      throw new ConflictException('Le locataire a retiré sa demande.');
    }
    throw new ConflictException('Cette demande a déjà reçu une réponse.');
  }
}
