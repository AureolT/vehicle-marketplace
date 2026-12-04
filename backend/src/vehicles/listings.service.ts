import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { shortName } from '../bookings/booking-messages.js';
import { toCityDto } from '../cities/cities.service.js';
import type { Env } from '../config/env.schema.js';
import type { Prisma, VehiclePhotoView } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { emptyRating, type RatingSummary, ratingStats } from '../reviews/review-stats.js';
import { quote } from './pricing.js';
import { localToday, rentalDays, rentalWindowProblem } from './rental-calendar.js';
import { publicPhotoPath } from './vehicle-photos.service.js';
import {
  LISTING_SEARCH_POLICY,
  type ListingQuoteQuery,
  type ListingSearchQuery,
} from './listings.schemas.js';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const listingSelect = {
  id: true,
  make: true,
  model: true,
  year: true,
  category: true,
  transmission: true,
  fuel: true,
  seats: true,
  airConditioning: true,
  color: true,
  description: true,
  district: true,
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
  publishedAt: true,
  ownerUserId: true,
  agencyId: true,
  city: { select: { id: true, name: true, slug: true } },
  owner: { select: { firstName: true, lastName: true } },
  agency: { select: { name: true } },
  photos: {
    orderBy: { position: 'asc' },
    select: { id: true, view: true },
  },
} satisfies Prisma.VehicleSelect;

type ListingRow = Prisma.VehicleGetPayload<{ select: typeof listingSelect }>;

// Annonce visible du public : publiée, et son propriétaire (compte actif ou agence vérifiée) en règle.
export const VISIBLE: Prisma.VehicleWhereInput = {
  status: 'PUBLISHED',
  OR: [{ agencyId: null, owner: { status: 'ACTIVE' } }, { agency: { status: 'VERIFIED' } }],
};

export const toPublisher = (row: {
  agency: { name: string } | null;
  owner: { firstName: string; lastName: string } | null;
}) =>
  row.agency
    ? { kind: 'AGENCY' as const, displayName: row.agency.name, badge: 'Agence vérifiée' as const }
    : {
        kind: 'OWNER' as const,
        displayName: shortName(row.owner!),
        badge: 'Identité vérifiée' as const,
      };

export const toPublicPhoto = (photo: { id: string; view: VehiclePhotoView }) => ({
  url: publicPhotoPath(photo.id),
  thumbnailUrl: `${publicPhotoPath(photo.id)}?taille=miniature`,
  view: photo.view,
});

interface Stay {
  start: Date;
  end: Date;
}

@Injectable()
export class ListingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async search(query: ListingSearchQuery) {
    const stay = this.stay(query.startsOn, query.endsOn);
    const where: Prisma.VehicleWhereInput = {
      ...VISIBLE,
      city: { slug: query.city, countryCode: query.country, active: true },
      ...(query.category ? { category: { in: query.category } } : {}),
      ...(query.transmission ? { transmission: query.transmission } : {}),
      ...(query.minSeats ? { seats: { gte: query.minSeats } } : {}),
      ...(query.maxDailyPrice ? { dailyPrice: { lte: query.maxDailyPrice } } : {}),
      ...(query.driver === 'with' ? { driverOption: { in: ['WITH_DRIVER', 'BOTH'] } } : {}),
      ...(query.driver === 'without' ? { driverOption: { in: ['WITHOUT_DRIVER', 'BOTH'] } } : {}),
      ...(stay ? this.freeFor(stay) : {}),
    };
    const orderBy: Prisma.VehicleOrderByWithRelationInput[] =
      query.sort === 'recent'
        ? [{ publishedAt: 'desc' }, { id: 'asc' }]
        : [{ dailyPrice: query.sort === 'price_asc' ? 'asc' : 'desc' }, { id: 'asc' }];
    const [rows, total] = await Promise.all([
      this.prisma.vehicle.findMany({
        where,
        orderBy,
        skip: (query.page - 1) * LISTING_SEARCH_POLICY.pageSize,
        take: LISTING_SEARCH_POLICY.pageSize,
        select: listingSelect,
      }),
      this.prisma.vehicle.count({ where }),
    ]);
    const withDriver = query.driver === 'with';
    const ratings = await this.ratings(rows);
    return {
      data: rows.map((row) => this.toSummary(row, ratings, stay, withDriver)),
      page: query.page,
      pageSize: LISTING_SEARCH_POLICY.pageSize,
      total,
    };
  }

  async detail(vehicleId: string, query: ListingQuoteQuery) {
    const row = await this.prisma.vehicle.findFirst({
      where: { ...VISIBLE, id: vehicleId },
      select: listingSelect,
    });
    if (!row) throw new NotFoundException('Annonce introuvable.');
    const stay = this.stay(query.startsOn, query.endsOn);
    if (stay) {
      const problem = rentalWindowProblem(row, stay.start, stay.end);
      if (problem) throw new BadRequestException(`startsOn: ${problem}`);
    }
    const summary = this.toSummary(row, await this.ratings([row]), stay, query.withDriver ?? false);
    return {
      ...summary,
      color: row.color,
      description: row.description,
      weeklyDiscountPercent: row.weeklyDiscountPercent,
      monthlyDiscountPercent: row.monthlyDiscountPercent,
      depositAmount: row.depositAmount,
      dailyMileageLimitKm: row.dailyMileageLimitKm,
      minRentalDays: row.minRentalDays,
      maxRentalDays: row.maxRentalDays,
      noticeDays: row.noticeDays,
      photos: row.photos.map(toPublicPhoto),
      available: stay ? await this.isFree(vehicleId, stay) : null,
    };
  }

  // Annonces publiées d'un loueur, pour son profil public : les plus récentes d'abord.
  async publishedBy(owner: { ownerUserId: string } | { agencyId: string }) {
    const rows = await this.prisma.vehicle.findMany({
      where: { ...VISIBLE, ...owner },
      orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
      take: LISTING_SEARCH_POLICY.pageSize,
      select: listingSelect,
    });
    const ratings = await this.ratings(rows);
    return rows.map((row) => this.toSummary(row, ratings, null, false));
  }

  private ratings(rows: { id: string }[]) {
    return ratingStats(
      this.prisma,
      'vehicle',
      rows.map(({ id }) => id),
      this.config.get('REVIEW_MIN_FOR_AVERAGE', { infer: true }),
    );
  }

  async isFree(vehicleId: string, { start, end }: Stay): Promise<boolean> {
    const overlapping = await this.prisma.vehicleUnavailability.count({
      where: { vehicleId, startsOn: { lte: end }, endsOn: { gte: start } },
    });
    return overlapping === 0;
  }

  private stay(startsOn?: string, endsOn?: string): Stay | null {
    if (!startsOn && !endsOn) return null;
    if (!startsOn || !endsOn) {
      throw new BadRequestException('startsOn: indiquez les deux dates, ou aucune');
    }
    const start = day(startsOn);
    const end = day(endsOn);
    if (end < start) throw new BadRequestException('endsOn: la fin précède le début');
    if (start < localToday()) {
      throw new BadRequestException('startsOn: la location ne peut pas commencer dans le passé');
    }
    if (rentalDays(start, end) > LISTING_SEARCH_POLICY.maxRentalDays) {
      throw new BadRequestException(`endsOn: ${LISTING_SEARCH_POLICY.maxRentalDays} jours au plus`);
    }
    return { start, end };
  }

  // Libre sur les dates : préavis et durées de l'annonce respectés, aucune indisponibilité qui chevauche.
  private freeFor({ start, end }: Stay): Prisma.VehicleWhereInput {
    const leadDays = rentalDays(localToday(), start) - 1;
    const days = rentalDays(start, end);
    return {
      noticeDays: { lte: leadDays },
      minRentalDays: { lte: days },
      maxRentalDays: { gte: days },
      unavailabilities: { none: { startsOn: { lte: end }, endsOn: { gte: start } } },
    };
  }

  private toSummary(
    row: ListingRow,
    ratings: Map<string, RatingSummary>,
    stay: Stay | null,
    wantsDriver: boolean,
  ) {
    const withDriver =
      row.driverOption === 'WITH_DRIVER' || (row.driverOption === 'BOTH' && wantsDriver);
    const [cover] = row.photos;
    return {
      id: row.id,
      make: row.make,
      model: row.model,
      year: row.year,
      category: row.category,
      transmission: row.transmission,
      fuel: row.fuel,
      seats: row.seats,
      airConditioning: row.airConditioning,
      city: toCityDto(row.city),
      district: row.district,
      currency: row.currency,
      dailyPrice: row.dailyPrice,
      driverOption: row.driverOption,
      driverDailyPrice: row.driverDailyPrice,
      coverPhoto: cover ? toPublicPhoto(cover) : null,
      publisher: { ...toPublisher(row), profileId: (row.agencyId ?? row.ownerUserId)! },
      rating: ratings.get(row.id) ?? emptyRating(),
      quote: stay
        ? {
            ...quote(row, rentalDays(stay.start, stay.end), withDriver),
            withDriver,
          }
        : null,
      publishedAt: row.publishedAt!,
    };
  }
}
