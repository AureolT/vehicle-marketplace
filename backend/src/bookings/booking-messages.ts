import type { NotificationsService } from '../notifications/notifications.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { CALENDAR_POLICY } from '../vehicles/rental-calendar.js';

export const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });

export const deadlineFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: CALENDAR_POLICY.timeZone,
});

export const period = (booking: { startsOn: Date; endsOn: Date }) =>
  `du ${dateFormat.format(booking.startsOn)} au ${dateFormat.format(booking.endsOn)}`;

// Prénom et initiale du nom. Un compte effacé (CU-DON-01) n'a plus de nom : « Ancien membre ».
export const shortName = (person: { firstName: string; lastName: string }) =>
  person.lastName
    ? `${person.firstName} ${person.lastName.charAt(0).toUpperCase()}.`
    : person.firstName;

// Personnes prévenues côté loueur : le propriétaire particulier, ou le titulaire et les gérants de l'agence.
export async function bookingManagers(
  tx: Prisma.TransactionClient,
  booking: { ownerUserId: string | null; agencyId: string | null },
): Promise<string[]> {
  if (booking.ownerUserId) return [booking.ownerUserId];
  const members = await tx.agencyMember.findMany({
    where: { agencyId: booking.agencyId!, role: { in: ['OWNER', 'MANAGER'] } },
    select: { userId: true },
  });
  return [...new Set(members.map((member) => member.userId))];
}

const amountFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export const formatFcfa = (amount: number) => `${amountFormat.format(amount)} FCFA`;

// Prévient le chauffeur affecté quand sa mission disparaît (annulation, expiration).
export async function notifyMissionRemoved(
  notifications: NotificationsService,
  tx: Prisma.TransactionClient,
  booking: {
    id: string;
    reference: string;
    driverId: string | null;
    startsOn: Date;
    endsOn: Date;
    vehicle: { make: string; model: string };
  },
  reason: string,
): Promise<string[]> {
  if (!booking.driverId) return [];
  const notification = await notifications.record(
    {
      userId: booking.driverId,
      type: 'MISSION_REMOVED',
      title: 'Mission annulée',
      body: `La location ${booking.reference} de la ${booking.vehicle.make} ${booking.vehicle.model} ${period(booking)} ${reason} : la mission est retirée.`,
      link: '/compte/missions',
    },
    tx,
  );
  return [notification.id];
}
