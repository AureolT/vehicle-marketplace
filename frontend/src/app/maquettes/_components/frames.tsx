import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/brand/logo';
import { cx } from '@/lib/cx';
import { Avatar } from './ui';

const focus = 'rounded-sm focus-visible:outline-2 focus-visible:outline-focus';

function Footer({ width }: { width: string }) {
  return (
    <footer className="mt-auto border-t border-default bg-surface">
      <div
        className={cx(
          'mx-auto flex flex-col gap-4 px-5 py-8 text-small text-secondary sm:flex-row sm:justify-between sm:px-8',
          width,
        )}
      >
        <Logo className="text-h3" />
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          <li>
            <Link href="/maquettes/espace/tableau-de-bord" className="hover:text-brand">
              Mettre mon véhicule en location
            </Link>
          </li>
          <li>
            <Link href="/maquettes/espace/tableau-de-bord" className="hover:text-brand">
              Créer une agence
            </Link>
          </li>
          <li>
            <Link href="/maquettes/aide" className="hover:text-brand">
              Aide
            </Link>
          </li>
          <li>
            <Link href="/maquettes/conditions" className="hover:text-brand">
              Conditions
            </Link>
          </li>
        </ul>
      </div>
    </footer>
  );
}

export function PublicFrame({
  children,
  signedIn = false,
  wide = false,
}: {
  children: ReactNode;
  signedIn?: boolean;
  wide?: boolean;
}) {
  const width = wide ? 'max-w-5xl' : 'max-w-3xl';
  return (
    <>
      <header className="border-b border-default bg-surface">
        <div
          className={cx('mx-auto flex items-center justify-between gap-4 px-5 py-4 sm:px-8', width)}
        >
          <Link href="/maquettes/accueil" className={focus}>
            <Logo className="text-h2" />
          </Link>
          {signedIn ? (
            <Link
              href="/maquettes/locations"
              className={cx('flex items-center gap-2 text-small font-medium', focus)}
            >
              <span className="max-sm:sr-only">Mes réservations</span>
              <Avatar name="Rodrigue Agossou" size="sm" />
            </Link>
          ) : (
            <nav aria-label="Compte" className="flex items-center gap-4 text-small font-medium">
              <Link href="/connexion" className="text-brand hover:underline">
                Se connecter
              </Link>
              <Link
                href="/inscription"
                className="rounded-md bg-brand px-4 py-2 text-on-brand hover:bg-brand-hover"
              >
                Créer un compte
              </Link>
            </nav>
          )}
        </div>
      </header>
      <main className={cx('mx-auto flex w-full flex-1 flex-col gap-8 px-5 py-8 sm:px-8', width)}>
        {children}
      </main>
      <Footer width={width} />
    </>
  );
}

export type Space = 'renter' | 'owner' | 'agency' | 'driver' | 'admin';

const tabs: Record<Space, { label: string; href: string }[]> = {
  renter: [
    { label: 'Mes réservations', href: '/maquettes/locations' },
    { label: 'Profil', href: '/compte/profil' },
    { label: 'Notifications', href: '/compte/notifications' },
  ],
  owner: [
    { label: 'Tableau de bord', href: '/maquettes/proprietaire' },
    { label: 'Demandes', href: '/maquettes/espace/demandes' },
    { label: 'Mes véhicules', href: '/compte/vehicules' },
    { label: 'Versements', href: '/maquettes/espace/versements' },
    { label: 'Profil', href: '/compte/profil' },
  ],
  agency: [
    { label: 'Tableau de bord', href: '/maquettes/espace/tableau-de-bord' },
    { label: 'Demandes', href: '/maquettes/espace/demandes' },
    { label: 'Véhicules', href: '/compte/vehicules' },
    { label: 'Équipe', href: '/maquettes/espace/equipe' },
    { label: 'Versements', href: '/maquettes/espace/versements' },
  ],
  driver: [{ label: 'Mes missions', href: '/maquettes/espace/chauffeur' }],
  admin: [
    { label: 'Tableau de bord', href: '/maquettes/admin' },
    { label: 'Vérifications', href: '/compte/administration/verifications' },
    { label: 'Litiges', href: '/maquettes/admin/litiges' },
    { label: 'Avis signalés', href: '/maquettes/admin/avis' },
    { label: 'Versements', href: '/maquettes/admin/versements' },
    { label: 'Réglages', href: '/maquettes/admin/reglages' },
    { label: 'Journal d’audit', href: '/maquettes/admin/audit' },
  ],
};

const spaceUsers: Record<Space, string> = {
  renter: 'Rodrigue Agossou',
  owner: 'Koffi Adjovi',
  agency: 'Adjoa Houénou',
  driver: 'Paul Hounkpè',
  admin: 'Opératrice Dohoun',
};

const spaceNames: Record<Space, string> = {
  renter: 'Espace locataire',
  owner: 'Espace propriétaire',
  agency: 'Houénou Auto · Titulaire',
  driver: 'Houénou Auto · Chauffeur',
  admin: 'Administration Dohoun',
};

export function AccountFrame({
  space,
  active,
  children,
}: {
  space: Space;
  active: string;
  children: ReactNode;
}) {
  return (
    <>
      <header className="border-b border-default bg-surface">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link href="/maquettes/accueil" className={focus}>
            <Logo className="text-h2" />
          </Link>
          <span className="flex items-center gap-2 text-small">
            <span className="text-secondary max-sm:sr-only">{spaceNames[space]}</span>
            <Avatar name={spaceUsers[space]} size="sm" />
          </span>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 py-4 sm:px-8">
        <nav aria-label="Espace compte" className="-mx-1 flex gap-1 overflow-x-auto">
          {tabs[space].map(({ label, href }) => (
            <Link
              key={label}
              href={href}
              aria-current={label === active ? 'page' : undefined}
              className={cx(
                'shrink-0 rounded-md px-3 py-2 text-small font-medium',
                'focus-visible:outline-2 focus-visible:outline-focus',
                label === active ? 'bg-brand-subtle text-brand' : 'text-secondary hover:bg-subtle',
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <main className="flex flex-1 flex-col gap-6 pb-10">{children}</main>
      </div>
    </>
  );
}

export function PageHeading({
  title,
  intro,
  back,
}: {
  title: string;
  intro?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <div className="flex flex-col gap-2">
      {back && (
        <Link href={back.href} className="w-fit text-small text-brand hover:underline">
          ← {back.label}
        </Link>
      )}
      <h1 className="text-h1">{title}</h1>
      {intro && <p className="text-body text-secondary">{intro}</p>}
    </div>
  );
}
