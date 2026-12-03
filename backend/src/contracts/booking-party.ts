import { MANAGEMENT_ROLES } from '../agencies/agency-access.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

// Place d'un compte dans une réservation : locataire, loueur (propriétaire particulier, titulaire ou
// gérant de l'agence) ou chauffeur affecté. null : aucune, la réservation lui est cachée (404).
export type BookingParty = 'RENTER' | 'MANAGER' | 'DRIVER';

export async function bookingPartyOf(
  prisma: Pick<PrismaService, 'agencyMember'>,
  userId: string,
  booking: {
    renterId: string;
    ownerUserId: string | null;
    agencyId: string | null;
    driverId: string | null;
  },
): Promise<BookingParty | null> {
  if (booking.renterId === userId) return 'RENTER';
  if (booking.ownerUserId === userId) return 'MANAGER';
  if (booking.agencyId) {
    const member = await prisma.agencyMember.count({
      where: { agencyId: booking.agencyId, userId, role: { in: MANAGEMENT_ROLES } },
    });
    if (member > 0) return 'MANAGER';
  }
  if (booking.driverId === userId) return 'DRIVER';
  return null;
}
