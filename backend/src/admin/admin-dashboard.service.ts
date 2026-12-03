import { Injectable } from '@nestjs/common';
import { departureOf } from '../bookings/booking-rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { localToday } from '../vehicles/rental-calendar.js';

const iso = (date: Date | null | undefined) => date?.toISOString() ?? null;

// Tableau de bord (CU-ADM-01) : des nombres, des anciennetés et des échéances, aucune donnée
// personnelle. Les chiffres du mois sont calculés depuis les réservations et le journal des
// mouvements, au mois du Bénin.
@Injectable()
export class AdminDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(now = new Date()) {
    const today = localToday(now);
    const monthStart = departureOf(new Date(`${today.toISOString().slice(0, 7)}-01T00:00:00.000Z`));
    const verifications = (kinds: ('IDENTITY' | 'DRIVER_LICENSE' | 'AGENCY' | 'VEHICLE')[]) =>
      this.prisma.verificationRequest.aggregate({
        where: { status: 'PENDING', kind: { in: kinds } },
        _count: true,
        _min: { submittedAt: true },
      });
    const [
      people,
      agencies,
      vehicles,
      disputes,
      overdueDisputes,
      reported,
      transfersToFix,
      waitingBalance,
      setAside,
      confirmed,
      ledger,
      published,
      publishedByAgencies,
    ] = await Promise.all([
      verifications(['IDENTITY', 'DRIVER_LICENSE']),
      verifications(['AGENCY']),
      verifications(['VEHICLE']),
      this.prisma.dispute.aggregate({
        where: { status: { in: ['OPEN', 'IN_REVIEW'] } },
        _count: true,
        _min: { decideBy: true, createdAt: true },
      }),
      this.prisma.dispute.count({
        where: { status: { in: ['OPEN', 'IN_REVIEW'] }, decideBy: { lt: now } },
      }),
      this.prisma.reviewReport.findMany({
        where: { resolvedAt: null },
        distinct: ['reviewId'],
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
      this.prisma.transfer.aggregate({
        where: { status: 'ACTION_REQUIRED' },
        _count: true,
        _min: { updatedAt: true },
      }),
      this.prisma.transfer.aggregate({
        where: { status: 'READY', waitingFor: { in: ['PLATFORM_BALANCE', 'PROVIDER_SETUP'] } },
        _count: true,
        _min: { createdAt: true },
      }),
      this.prisma.payment.aggregate({
        where: { status: 'SET_ASIDE', transfers: { none: { reason: 'SET_ASIDE_REFUND' } } },
        _count: true,
        _min: { completedAt: true },
      }),
      this.prisma.booking.count({ where: { paidAt: { gte: monthStart } } }),
      this.prisma.ledgerEntry.groupBy({
        by: ['type'],
        where: {
          createdAt: { gte: monthStart },
          type: { in: ['PAYMENT', 'COMMISSION', 'COMMISSION_REFUND'] },
        },
        _sum: { amount: true },
      }),
      this.prisma.vehicle.count({ where: { status: 'PUBLISHED' } }),
      this.prisma.vehicle.count({ where: { status: 'PUBLISHED', agencyId: { not: null } } }),
    ]);
    const sum = (type: string) => ledger.find((row) => row.type === type)?._sum.amount ?? 0;
    return {
      queues: {
        people: { count: people._count, oldestAt: iso(people._min.submittedAt) },
        agencies: { count: agencies._count, oldestAt: iso(agencies._min.submittedAt) },
        vehicles: { count: vehicles._count, oldestAt: iso(vehicles._min.submittedAt) },
        disputes: {
          count: disputes._count,
          oldestAt: iso(disputes._min.createdAt),
          nextDecisionBy: iso(disputes._min.decideBy),
          overdue: overdueDisputes,
        },
        reviews: { count: reported.length, oldestAt: iso(reported[0]?.createdAt) },
        transfers: {
          count: transfersToFix._count,
          oldestAt: iso(transfersToFix._min.updatedAt),
          waitingBalance: waitingBalance._count,
          waitingSince: iso(waitingBalance._min.createdAt),
        },
        setAsidePayments: { count: setAside._count, oldestAt: iso(setAside._min.completedAt) },
      },
      month: {
        from: monthStart.toISOString(),
        confirmedBookings: confirmed,
        paidAmount: sum('PAYMENT'),
        commissionAmount: Math.max(sum('COMMISSION') - sum('COMMISSION_REFUND'), 0),
        publishedListings: published,
        publishedByAgencies,
      },
    };
  }
}
