import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { roundedAverage } from './review-rules.js';

export interface RatingSummary {
  count: number;
  average: number | null;
  vehicleAverage: number | null;
  punctualityAverage: number | null;
  communicationAverage: number | null;
}

export const emptyRating = (): RatingSummary => ({
  count: 0,
  average: null,
  vehicleAverage: null,
  punctualityAverage: null,
  communicationAverage: null,
});

// Ce qu'on note : un véhicule, un propriétaire, une agence (avis des locataires), ou un locataire (avis
// des loueurs). Seuls les avis publiés et non masqués comptent (CU-AVI-02).
export type RatingSubject = 'vehicle' | 'owner' | 'agency' | 'renter';

const SUBJECT: Record<RatingSubject, { column: Prisma.Sql; side: 'RENTER' | 'OWNER' }> = {
  vehicle: { column: Prisma.sql`b.vehicle_id`, side: 'RENTER' },
  owner: { column: Prisma.sql`b.owner_user_id`, side: 'RENTER' },
  agency: { column: Prisma.sql`b.agency_id`, side: 'RENTER' },
  renter: { column: Prisma.sql`b.renter_id`, side: 'OWNER' },
};

interface StatsRow {
  subject: string;
  count: number;
  rating: number;
  vehicle: number;
  punctuality: number;
  communication: number;
}

export async function ratingStats(
  prisma: Pick<PrismaService, '$queryRaw'>,
  subject: RatingSubject,
  ids: string[],
  minimum: number,
): Promise<Map<string, RatingSummary>> {
  const stats = new Map<string, RatingSummary>();
  if (ids.length === 0) return stats;
  const { column, side } = SUBJECT[subject];
  const rows = await prisma.$queryRaw<StatsRow[]>`
    SELECT ${column} AS subject, count(*)::int AS count, sum(r.rating)::int AS rating,
      sum(r.vehicle_rating)::int AS vehicle, sum(r.punctuality_rating)::int AS punctuality,
      sum(r.communication_rating)::int AS communication
    FROM reviews r JOIN bookings b ON b.id = r.booking_id
    WHERE r.side = ${side}::"ReviewSide" AND r.published_at IS NOT NULL AND r.hidden_at IS NULL
      AND ${column} = ANY(${ids}::uuid[])
    GROUP BY ${column}`;
  for (const row of rows) {
    stats.set(row.subject, {
      count: row.count,
      average: roundedAverage(row.rating, row.count, minimum),
      vehicleAverage: roundedAverage(row.vehicle, row.count, minimum),
      punctualityAverage: roundedAverage(row.punctuality, row.count, minimum),
      communicationAverage: roundedAverage(row.communication, row.count, minimum),
    });
  }
  return stats;
}

export async function ratingOf(
  prisma: Pick<PrismaService, '$queryRaw'>,
  subject: RatingSubject,
  id: string,
  minimum: number,
): Promise<RatingSummary> {
  return (await ratingStats(prisma, subject, [id], minimum)).get(id) ?? emptyRating();
}
