import type { Agency, AgencyRole } from '../generated/prisma/client.js';
import { sortRoles } from './agency-access.service.js';

export const toAgencyDto = (agency: Agency, myRoles: AgencyRole[]) => ({
  id: agency.id,
  name: agency.name,
  phone: agency.phone,
  email: agency.email,
  city: agency.city,
  countryCode: agency.countryCode,
  status: agency.status,
  myRoles: sortRoles(myRoles),
  createdAt: agency.createdAt,
});

interface MembershipRow {
  role: AgencyRole;
  joinedAt: Date;
  user: { id: string; firstName: string; lastName: string; phone: string | null };
}

// Une ligne par rôle en base ; l'API présente un membre par personne avec ses rôles cumulés.
export function toMemberDtos(rows: MembershipRow[]) {
  const byUser = new Map<string, MembershipRow[]>();
  for (const row of rows) byUser.set(row.user.id, [...(byUser.get(row.user.id) ?? []), row]);
  return [...byUser.values()]
    .map((memberRows) => {
      const { user } = memberRows[0] as MembershipRow;
      return {
        userId: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        roles: sortRoles(memberRows.map(({ role }) => role)),
        joinedAt: new Date(Math.min(...memberRows.map(({ joinedAt }) => joinedAt.getTime()))),
      };
    })
    .sort(
      (a, b) =>
        Number(b.roles.includes('OWNER')) - Number(a.roles.includes('OWNER')) ||
        a.joinedAt.getTime() - b.joinedAt.getTime(),
    );
}

export const membershipSelect = {
  role: true,
  joinedAt: true,
  user: { select: { id: true, firstName: true, lastName: true, phone: true } },
} as const;
