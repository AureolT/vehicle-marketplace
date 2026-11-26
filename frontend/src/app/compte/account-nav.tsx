'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cx } from '@/lib/cx';

const links = [
  { href: '/compte', label: 'Mon compte' },
  { href: '/compte/profil', label: 'Profil' },
  { href: '/compte/agences', label: 'Agences' },
];

export function AccountNav() {
  return <AccountNavLinks pathname={usePathname()} />;
}

export function AccountNavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Espace compte" className="-mx-1 flex gap-1 overflow-x-auto">
      {links.map(({ href, label }) => {
        const active = href === '/compte' ? pathname === href : !!pathname?.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'shrink-0 rounded-md px-3 py-2 text-small font-medium',
              'focus-visible:outline-2 focus-visible:outline-focus',
              active ? 'bg-brand-subtle text-brand' : 'text-secondary hover:bg-subtle',
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
