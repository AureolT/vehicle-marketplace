import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { shortName } from '../bookings/booking-messages.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReviewQueriesService } from '../reviews/review-queries.service.js';
import { ratingOf } from '../reviews/review-stats.js';
import { ListingsService } from '../vehicles/listings.service.js';
import { VerificationService } from '../verification/verification.service.js';

const notFound = () => new NotFoundException('Profil introuvable.');

// Profils publics des loueurs (CU-AVI-02) : un propriétaire actif, ou une agence vérifiée. Un compte
// suspendu, une agence non vérifiée ou un compte qui n'est pas loueur : 404.
@Injectable()
export class ProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly verification: VerificationService,
    private readonly listings: ListingsService,
    private readonly reviews: ReviewQueriesService,
  ) {}

  async owner(userId: string) {
    const user = await this.findOwner(userId);
    const [identityVerified, completedRentals, rating, listings] = await Promise.all([
      this.verification.isPersonVerified(user.id, 'IDENTITY'),
      this.prisma.booking.count({ where: { ownerUserId: user.id, status: 'COMPLETED' } }),
      ratingOf(this.prisma, 'owner', user.id, this.reviews.settings.minForAverage),
      this.listings.publishedBy({ ownerUserId: user.id }),
    ]);
    return {
      kind: 'OWNER' as const,
      id: user.id,
      displayName: shortName(user),
      badges: [
        ...(identityVerified ? (['Identité vérifiée'] as const) : []),
        ...(user.phoneVerifiedAt ? (['Téléphone vérifié'] as const) : []),
      ],
      memberSince: user.createdAt.toISOString(),
      city: listings[0]?.city.name ?? null,
      completedRentals,
      rating,
      listings,
    };
  }

  async agency(agencyId: string) {
    const agency = await this.findAgency(agencyId);
    const [completedRentals, rating, listings] = await Promise.all([
      this.prisma.booking.count({ where: { agencyId, status: 'COMPLETED' } }),
      ratingOf(this.prisma, 'agency', agencyId, this.reviews.settings.minForAverage),
      this.listings.publishedBy({ agencyId }),
    ]);
    return {
      kind: 'AGENCY' as const,
      id: agency.id,
      displayName: agency.name,
      badges: ['Agence vérifiée' as const],
      memberSince: agency.createdAt.toISOString(),
      city: agency.city,
      completedRentals,
      rating,
      listings,
    };
  }

  async ownerReviews(userId: string, page: number, viewer: AuthenticatedUser | null) {
    await this.findOwner(userId);
    return this.reviews.ofOwner(userId, page, viewer);
  }

  async agencyReviews(agencyId: string, page: number, viewer: AuthenticatedUser | null) {
    await this.findAgency(agencyId);
    return this.reviews.ofAgency(agencyId, page, viewer);
  }

  private async findOwner(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, status: 'ACTIVE', roles: { some: { role: 'OWNER' } } },
      select: { id: true, firstName: true, lastName: true, phoneVerifiedAt: true, createdAt: true },
    });
    if (!user) throw notFound();
    return user;
  }

  private async findAgency(agencyId: string) {
    const agency = await this.prisma.agency.findFirst({
      where: { id: agencyId, status: 'VERIFIED' },
      select: { id: true, name: true, city: true, createdAt: true },
    });
    if (!agency) throw notFound();
    return agency;
  }
}
