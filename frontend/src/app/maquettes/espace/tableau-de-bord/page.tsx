import type { Metadata } from 'next';
import Link from 'next/link';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon, type IconName } from '../../_components/icons';
import { Badge, Panel, Stat } from '../../_components/ui';

export const metadata: Metadata = { title: 'Tableau de bord de l’agence' };

const todo: { icon: IconName; text: string; href: string; tone: string }[] = [
  {
    icon: 'clock',
    text: '2 demandes de réservation à traiter (la plus ancienne expire dans 3 h)',
    href: '/maquettes/espace/demandes',
    tone: 'bg-accent-subtle text-primary',
  },
  {
    icon: 'camera',
    text: 'Demain 9 h : état des lieux de départ · Toyota RAV4 · Aïcha B.',
    href: '/maquettes/espace/etat-des-lieux',
    tone: 'bg-brand-subtle text-brand',
  },
  {
    icon: 'document',
    text: 'Assurance du Land Cruiser Prado : expire dans 12 jours',
    href: '/compte/vehicules',
    tone: 'bg-danger-subtle text-danger',
  },
];

const departures = [
  { when: 'Demain, 9 h', vehicle: 'Toyota RAV4', renter: 'Aïcha B.', driver: 'Sans chauffeur' },
  {
    when: 'Jeu. 3 déc., 7 h',
    vehicle: 'Land Cruiser Prado',
    renter: 'Serge T.',
    driver: 'Chauffeur : Paul H.',
  },
  {
    when: 'Sam. 5 déc., 14 h',
    vehicle: 'Toyota RAV4',
    renter: 'Nadège H.',
    driver: 'Sans chauffeur',
  },
];

const activity = [
  {
    who: 'Brice Z. (gérant)',
    what: 'a accepté la demande de Serge T. (Land Cruiser Prado)',
    when: 'il y a 2 h',
  },
  {
    who: 'Brice Z. (gérant)',
    what: 'a modifié le prix du RAV4 : 38 000 → 40 000 FCFA',
    when: 'hier',
  },
  { who: 'Vous', what: 'avez invité Paul H. comme chauffeur', when: '27 nov.' },
];

export default function AgencyDashboardMockup() {
  return (
    <AccountFrame space="agency" active="Tableau de bord">
      <div className="flex flex-col gap-2">
        <PageHeading title="Houénou Auto" />
        <div className="flex flex-wrap gap-2">
          <Badge tone="success">Agence vérifiée</Badge>
          <Badge tone="brand">Titulaire</Badge>
          <span className="text-small text-secondary">Gérant : Brice Z.</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Demandes" value="2" hint="à traiter" />
        <Stat label="Départs" value="5" hint="7 prochains jours" />
        <Stat label="Occupation" value="68 %" hint="novembre" />
        <Stat label="Versé" value="1,24 M" hint="FCFA en novembre" />
      </div>

      <Panel title="À faire">
        <ul className="flex flex-col gap-2">
          {todo.map(({ icon, text, href, tone }) => (
            <li key={text}>
              <Link href={href} className="flex items-center gap-3 rounded-md p-2 hover:bg-subtle">
                <span className={`flex size-9 items-center justify-center rounded-md ${tone}`}>
                  <Icon name={icon} className="size-4" />
                </span>
                <span className="flex-1 text-small">{text}</span>
                <Icon name="chevron" className="size-4 text-secondary" />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel
        title="Prochains départs"
        action={
          <Link href="/maquettes/espace/calendrier" className="text-small font-medium text-brand">
            Calendrier
          </Link>
        }
      >
        <ul className="flex flex-col">
          {departures.map(({ when, vehicle, renter, driver }) => (
            <li
              key={when}
              className="flex flex-wrap justify-between gap-2 border-t border-default py-3 first:border-t-0 first:pt-0"
            >
              <span className="flex flex-col">
                <span className="text-small font-medium">{vehicle}</span>
                <span className="text-caption text-secondary">
                  {renter} · {driver}
                </span>
              </span>
              <span className="text-small text-secondary">{when}</span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Activité de l’équipe">
        <ul className="flex flex-col gap-3">
          {activity.map(({ who, what, when }) => (
            <li key={what} className="text-small">
              <span className="font-medium">{who}</span> {what}{' '}
              <span className="text-caption text-secondary">· {when}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </AccountFrame>
  );
}
