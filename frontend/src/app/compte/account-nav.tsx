'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { drivesForAnAgency, receivesBookings } from '@/lib/bookings';
import { receivesPayouts } from '@/lib/payments';
import { useCurrentUser } from '@/lib/current-user';
import { cx } from '@/lib/cx';

// Un onglet n'apparaît que pour un rôle réellement détenu : un locataire seul ne voit pas d'onglet Agence.
// Les droits restent vérifiés par l'API sur chaque route.
export function AccountNav() {
  const pathname = usePathname();
  const { user, agencies, unreadNotifications } = useCurrentUser();
  const [onlyAgency] = agencies;

  const links: { href: string; label: string; active: boolean; count?: number }[] = [
    { href: '/compte', label: 'Mon compte', active: pathname === '/compte' },
    {
      href: '/compte/reservations',
      label: 'Mes réservations',
      active:
        pathname.startsWith('/compte/reservations') || pathname.startsWith('/compte/reserver'),
    },
    ...(receivesBookings(user.roles, agencies)
      ? [
          {
            href: '/compte/demandes',
            label: 'Demandes reçues',
            active: pathname.startsWith('/compte/demandes'),
          },
        ]
      : []),
    ...(drivesForAnAgency(agencies)
      ? [
          {
            href: '/compte/missions',
            label: 'Mes missions',
            active: pathname.startsWith('/compte/missions'),
          },
        ]
      : []),
    { href: '/compte/avis', label: 'Avis', active: pathname.startsWith('/compte/avis') },
    { href: '/compte/profil', label: 'Profil', active: pathname.startsWith('/compte/profil') },
    ...(user.roles.includes('OWNER')
      ? [
          {
            href: '/compte/vehicules',
            label: 'Mes véhicules',
            active: pathname.startsWith('/compte/vehicules'),
          },
        ]
      : []),
    ...(receivesPayouts(user.roles, agencies)
      ? [
          {
            href: '/compte/versements',
            label: 'Versements',
            active: pathname.startsWith('/compte/versements'),
          },
        ]
      : []),
    {
      href: '/compte/notifications',
      label: 'Notifications',
      active: pathname.startsWith('/compte/notifications'),
      count: unreadNotifications,
    },
    ...(agencies.length === 1 && onlyAgency
      ? [
          {
            href: `/compte/agences/${onlyAgency.id}`,
            label: onlyAgency.name,
            active: pathname.startsWith('/compte/agences/') && !pathname.endsWith('/nouvelle'),
          },
        ]
      : []),
    ...(agencies.length > 1
      ? [
          {
            href: '/compte/agences',
            label: 'Mes agences',
            active: pathname.startsWith('/compte/agences') && !pathname.endsWith('/nouvelle'),
          },
        ]
      : []),
    ...(user.roles.includes('ADMIN')
      ? [
          {
            href: '/compte/administration/verifications',
            label: 'Vérifications',
            active: pathname.startsWith('/compte/administration'),
          },
        ]
      : []),
  ];

  return (
    <nav aria-label="Espace compte" className="relative -mx-1 flex gap-1 overflow-x-auto">
      {links.map(({ href, label, active, count }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? 'page' : undefined}
          className={cx(
            'flex max-w-56 shrink-0 items-center gap-1.5 rounded-md px-3 py-2 text-small font-medium',
            'focus-visible:outline-2 focus-visible:outline-focus',
            active ? 'bg-brand-subtle text-brand' : 'text-secondary hover:bg-subtle',
          )}
        >
          <span className="truncate">{label}</span>
          {count ? (
            <span className="rounded-full bg-accent px-1.5 text-caption text-on-accent">
              {count > 99 ? '99+' : count}
              <span className="sr-only"> non lue{count > 1 ? 's' : ''}</span>
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}
