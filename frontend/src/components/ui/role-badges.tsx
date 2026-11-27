import type { Agency, UserProfile } from '@/lib/api/client';
import { agencyRoleLabels, roleLabels } from '@/lib/labels';

export function roleBadgeLabels(user: UserProfile, agencies: Agency[]): string[] {
  const personal = user.roles.map((role) => roleLabels[role]);
  const agencyRoles = agencies.flatMap((agency) =>
    agency.myRoles.map((role) => `${agencyRoleLabels[role]} — ${agency.name}`),
  );
  return [...personal, ...agencyRoles];
}

export function RoleBadges({ user, agencies }: { user: UserProfile; agencies: Agency[] }) {
  return (
    <ul aria-label="Vos rôles" className="flex flex-wrap gap-2">
      {roleBadgeLabels(user, agencies).map((label) => (
        <li
          key={label}
          className="rounded-sm bg-brand-subtle px-2 py-0.5 text-caption font-medium text-brand"
        >
          {label}
        </li>
      ))}
    </ul>
  );
}
