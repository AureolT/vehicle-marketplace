import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import {
  type AuthenticatedUser,
  type RequestContext,
  SessionService,
  toAuthenticatedUser,
  userSelect,
} from '../auth/session.service.js';
import { period } from '../bookings/booking-messages.js';
import { BookingCancellationService } from '../bookings/booking-cancellation.service.js';
import type { Prisma, UserStatus } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminUserListQuery, UpdateUserStatusInput } from './admin.schemas.js';

const adminUserSelect = {
  ...userSelect,
  suspendedAt: true,
  suspensionReason: true,
} as const;
type SelectedUser = Prisma.UserGetPayload<{ select: typeof adminUserSelect }>;

export interface AdminUser extends AuthenticatedUser {
  status: UserStatus;
  suspendedAt: Date | null;
  suspensionReason: string | null;
}

const toAdminUser = (user: SelectedUser): AdminUser => ({
  ...toAuthenticatedUser(user),
  status: user.status,
  suspendedAt: user.suspendedAt,
  suspensionReason: user.suspensionReason,
});

const ACTIVE_BOOKINGS = ['PENDING', 'ACCEPTED', 'CONFIRMED', 'IN_PROGRESS'] as const;
const DAY_MS = 24 * 3600 * 1000;

// Comptes (CU-ADM-04) : recherche, fiche, suspension avec un motif et réactivation.
@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly cancellations: BookingCancellationService,
  ) {}

  async list({ limit, cursor, search }: AdminUserListQuery) {
    const where: Prisma.UserWhereInput = {
      ...(cursor ? { id: { lt: cursor } } : {}),
      ...(search
        ? {
            OR: [
              { phone: { contains: search.replace(/[^\d+]/g, '') || search } },
              { email: { contains: search, mode: 'insensitive' } },
              { firstName: { contains: search, mode: 'insensitive' } },
              { lastName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const users = await this.prisma.user.findMany({
      where,
      orderBy: { id: 'desc' },
      take: limit + 1,
      select: adminUserSelect,
    });
    const page = users.slice(0, limit);
    return {
      data: page.map(toAdminUser),
      nextCursor: users.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  // Fiche d'un compte : jamais de mot de passe, de code ni de numéro de compte de versement complet.
  async detail(userId: string, now = new Date()) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: adminUserSelect,
    });
    if (!user) throw new NotFoundException('Utilisateur introuvable.');
    const since = new Date(now.getTime() - 90 * DAY_MS);
    const party: Prisma.BookingWhereInput = {
      OR: [{ renterId: userId }, { ownerUserId: userId }],
    };
    const [
      verifications,
      agencies,
      asRenter,
      asOwner,
      ownerCancellations,
      disputes,
      reportsOnReviews,
      reportsMade,
      vehicles,
    ] = await Promise.all([
      this.prisma.verificationRequest.findMany({
        where: { applicantId: userId, kind: { in: ['IDENTITY', 'DRIVER_LICENSE'] } },
        orderBy: { submittedAt: 'desc' },
        select: { kind: true, status: true, submittedAt: true },
      }),
      this.prisma.agencyMember.findMany({
        where: { userId },
        select: { role: true, agency: { select: { id: true, name: true, status: true } } },
      }),
      this.prisma.booking.groupBy({
        by: ['status'],
        where: { renterId: userId },
        _count: true,
      }),
      this.prisma.booking.groupBy({
        by: ['status'],
        where: { ownerUserId: userId },
        _count: true,
      }),
      this.prisma.booking.count({
        where: { ownerUserId: userId, cancelledBy: 'OWNER', cancelledAt: { gte: since } },
      }),
      this.prisma.dispute.findMany({
        where: { OR: [{ openedById: userId }, { booking: party }] },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { booking: { select: { reference: true } } },
      }),
      this.prisma.reviewReport.count({ where: { review: { authorId: userId } } }),
      this.prisma.reviewReport.count({ where: { reporterId: userId } }),
      this.prisma.vehicle.groupBy({
        by: ['status'],
        where: { ownerUserId: userId },
        _count: true,
      }),
    ]);
    const latest = (kind: 'IDENTITY' | 'DRIVER_LICENSE') =>
      verifications.find((request) => request.kind === kind)?.status ?? null;
    const counts = (rows: { status: string; _count: number }[]) => ({
      active: rows
        .filter((row) => (ACTIVE_BOOKINGS as readonly string[]).includes(row.status))
        .reduce((total, row) => total + row._count, 0),
      completed: rows.find((row) => row.status === 'COMPLETED')?._count ?? 0,
      total: rows.reduce((total, row) => total + row._count, 0),
    });
    return {
      ...toAdminUser(user),
      verification: { identity: latest('IDENTITY'), driverLicense: latest('DRIVER_LICENSE') },
      agencies: agencies.map((member) => ({
        id: member.agency.id,
        name: member.agency.name,
        status: member.agency.status,
        role: member.role,
      })),
      bookings: { asRenter: counts(asRenter), asOwner: counts(asOwner) },
      ownerCancellations90Days: ownerCancellations,
      vehicles: Object.fromEntries(vehicles.map((row) => [row.status, row._count])),
      disputes: disputes.map((dispute) => ({
        id: dispute.id,
        reference: dispute.reference,
        bookingReference: dispute.booking.reference,
        reason: dispute.reason,
        status: dispute.status,
        openedBy: dispute.openedBy,
        createdAt: dispute.createdAt.toISOString(),
      })),
      reports: { onTheirReviews: reportsOnReviews, made: reportsMade },
    };
  }

  // Suspension : sessions fermées, demandes reçues en attente refusées et demandes envoyées retirées ;
  // les réservations payées se poursuivent. Ses annonces et son profil public ne sont plus visibles
  // tant que le compte est suspendu.
  async setStatus(
    admin: AuthenticatedUser,
    userId: string,
    { status, reason }: UpdateUserStatusInput,
    context: RequestContext,
  ): Promise<AdminUser> {
    if (userId === admin.id) {
      throw new ConflictException('Vous ne pouvez pas modifier le statut de votre propre compte.');
    }
    const current = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { status: true },
    });
    if (!current) throw new NotFoundException('Utilisateur introuvable.');
    if (current.status === status) {
      throw new ConflictException(
        status === 'SUSPENDED' ? 'Ce compte est déjà suspendu.' : 'Ce compte est déjà actif.',
      );
    }
    const suspended = status === 'SUSPENDED';
    const now = new Date();
    const outcome = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        where: { id: userId, status: current.status },
        data: suspended
          ? { status, suspendedAt: now, suspensionReason: reason }
          : { status, suspendedAt: null, suspensionReason: null },
      });
      if (count === 0) throw new ConflictException('Ce compte a changé : rechargez la fiche.');
      const notificationIds: string[] = [];
      const declined = suspended ? await this.declineReceived(tx, userId, admin.id, now) : [];
      notificationIds.push(...declined.flatMap(({ notificationId }) => notificationId));
      const account = await this.notifications.record(
        suspended
          ? {
              userId,
              type: 'ACCOUNT_SUSPENDED',
              title: 'Compte suspendu',
              body: `Votre compte Dohoun est suspendu : « ${reason} ». Vos réservations déjà payées se poursuivent ; pour toute question, répondez à cet e-mail.`,
              link: '/connexion',
            }
          : {
              userId,
              type: 'ACCOUNT_REACTIVATED',
              title: 'Compte réactivé',
              body: 'Votre compte Dohoun est de nouveau actif : vous pouvez vous connecter, et vos annonces publiées sont de nouveau visibles.',
              link: '/compte',
            },
        tx,
      );
      notificationIds.push(account.id);
      return { notificationIds, declined: declined.length };
    });
    const revokedSessions = suspended ? await this.sessions.revokeAllForUser(userId) : 0;
    const withdrawn = suspended ? await this.withdrawSent(userId, admin, context) : 0;
    await Promise.all(outcome.notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.audit.record({
      action: suspended ? 'admin.user.suspended' : 'admin.user.reactivated',
      actorId: admin.id,
      targetType: 'user',
      targetId: userId,
      ...context,
      metadata: {
        reason,
        revokedSessions,
        declinedRequests: outcome.declined,
        withdrawnRequests: withdrawn,
      },
    });
    return toAdminUser(
      await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: adminUserSelect }),
    );
  }

  // Demandes en attente reçues par le propriétaire particulier : refusées, le locataire prévenu.
  private async declineReceived(
    tx: Prisma.TransactionClient,
    userId: string,
    adminId: string,
    now: Date,
  ) {
    const pending = await tx.booking.findMany({
      where: { ownerUserId: userId, agencyId: null, status: 'PENDING' },
      include: { vehicle: { select: { make: true, model: true } } },
    });
    const declined: { bookingId: string; notificationId: string }[] = [];
    for (const booking of pending) {
      const { count } = await tx.booking.updateMany({
        where: { id: booking.id, status: 'PENDING' },
        data: {
          status: 'DECLINED',
          declineReason: 'OTHER',
          respondedAt: now,
          respondedById: adminId,
        },
      });
      if (count === 0) continue;
      await tx.bookingEvent.create({
        data: {
          bookingId: booking.id,
          actorId: adminId,
          fromStatus: 'PENDING',
          toStatus: 'DECLINED',
        },
      });
      const notification = await this.notifications.record(
        {
          userId: booking.renterId,
          type: 'BOOKING_DECLINED',
          title: 'Demande refusée',
          body: `Le loueur de la ${booking.vehicle.make} ${booking.vehicle.model} ne peut plus recevoir de réservations sur Dohoun : votre demande ${period(booking)} est refusée. Aucun montant n’a été prélevé.`,
          link: `/compte/reservations/${booking.id}`,
        },
        tx,
      );
      declined.push({ bookingId: booking.id, notificationId: notification.id });
    }
    return declined;
  }

  // Demandes envoyées par le compte et pas encore acceptées : retirées comme par le locataire.
  private async withdrawSent(userId: string, admin: AuthenticatedUser, context: RequestContext) {
    const pending = await this.prisma.booking.findMany({
      where: { renterId: userId, status: 'PENDING' },
      select: { id: true },
    });
    let withdrawn = 0;
    for (const { id } of pending) {
      try {
        await this.cancellations.cancel(
          {
            bookingId: id,
            by: 'RENTER',
            actorId: admin.id,
            reason: 'OTHER',
            comment: 'Compte suspendu',
          },
          context,
        );
        withdrawn++;
      } catch (error) {
        this.logger.warn(`Demande ${id} non retirée : ${(error as Error).message}`);
      }
    }
    return withdrawn;
  }
}
