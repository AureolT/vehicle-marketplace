'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ADMIN_HOME } from '@/lib/admin';
import { cx } from '@/lib/cx';

const LINKS = [
  { href: ADMIN_HOME, label: 'Tableau de bord', exact: true },
  { href: `${ADMIN_HOME}/verifications`, label: 'Vérifications' },
  { href: `${ADMIN_HOME}/litiges`, label: 'Litiges' },
  { href: `${ADMIN_HOME}/avis`, label: 'Avis' },
  { href: `${ADMIN_HOME}/argent`, label: 'Argent' },
  { href: `${ADMIN_HOME}/comptes`, label: 'Comptes' },
  { href: `${ADMIN_HOME}/invitations`, label: 'Invitations' },
  { href: `${ADMIN_HOME}/annonces`, label: 'Annonces' },
  { href: `${ADMIN_HOME}/villes`, label: 'Villes' },
  { href: `${ADMIN_HOME}/reglages`, label: 'Réglages' },
  { href: `${ADMIN_HOME}/journal`, label: 'Journal' },
];

// Rubriques de l'administration, sous la navigation du compte.
export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Administration"
      className="-mx-1 flex gap-1 overflow-x-auto border-b border-default pb-2"
    >
      {LINKS.map(({ href, label, exact }) => {
        const active = exact ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'shrink-0 rounded-md px-3 py-1.5 text-small font-medium',
              'focus-visible:outline-2 focus-visible:outline-focus',
              active ? 'bg-subtle text-primary' : 'text-secondary hover:bg-subtle',
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
