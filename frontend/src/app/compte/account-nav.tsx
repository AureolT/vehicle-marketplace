'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCurrentUser } from '@/lib/current-user';
import { cx } from '@/lib/cx';

// Un onglet n'apparaît que pour un rôle réellement détenu : un locataire seul ne voit pas d'onglet Agence.
// Les droits restent vérifiés par l'API sur chaque route.
export function AccountNav() {
  const pathname = usePathname();
  const { user, agencies } = useCurrentUser();
  const [onlyAgency] = agencies;

  const links = [
    { href: '/compte', label: 'Mon compte', active: pathname === '/compte' },
    { href: '/compte/profil', label: 'Profil', active: pathname.startsWith('/compte/profil') },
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
    <nav aria-label="Espace compte" className="-mx-1 flex gap-1 overflow-x-auto">
      {links.map(({ href, label, active }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? 'page' : undefined}
          className={cx(
            'max-w-56 shrink-0 truncate rounded-md px-3 py-2 text-small font-medium',
            'focus-visible:outline-2 focus-visible:outline-focus',
            active ? 'bg-brand-subtle text-brand' : 'text-secondary hover:bg-subtle',
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
