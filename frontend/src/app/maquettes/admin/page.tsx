import type { Metadata } from 'next';
import Link from 'next/link';
import { AccountFrame, PageHeading } from '../_components/frames';
import { Icon } from '../_components/icons';
import { Badge, Panel, Stat, type Tone } from '../_components/ui';

export const metadata: Metadata = { title: 'Administration' };

const queues: { label: string; count: number; href: string; tone: Tone; oldest: string }[] = [
  {
    label: 'Identités et permis à vérifier',
    count: 14,
    href: '/compte/administration/verifications',
    tone: 'accent',
    oldest: 'plus ancienne : 6 h',
  },
  {
    label: 'Agences à vérifier',
    count: 2,
    href: '/compte/administration/verifications',
    tone: 'accent',
    oldest: 'plus ancienne : 1 j',
  },
  {
    label: 'Véhicules à contrôler',
    count: 9,
    href: '/compte/administration/verifications',
    tone: 'accent',
    oldest: 'plus ancienne : 3 h',
  },
  {
    label: 'Litiges ouverts',
    count: 3,
    href: '/maquettes/admin/litiges',
    tone: 'danger',
    oldest: '1 décision due aujourd’hui',
  },
  {
    label: 'Avis signalés',
    count: 1,
    href: '/maquettes/admin',
    tone: 'neutral',
    oldest: 'signalé hier',
  },
];

const alerts = [
  'Versement DOH-9QK1-Z2 en échec (numéro Moov invalide) · 2e tentative à 14 h',
  'Pic de SMS : 38 codes demandés pour le même numéro en 1 h · numéro bloqué 24 h',
];

export default function AdminDashboardMockup() {
  return (
    <AccountFrame space="admin" active="Tableau de bord">
      <PageHeading title="Tableau de bord" intro="Lundi 30 novembre 2026" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Réservations" value="128" hint="ce mois · +18 %" />
        <Stat label="Volume payé" value="21,4 M" hint="FCFA ce mois" />
        <Stat label="Commissions" value="2,1 M" hint="FCFA ce mois" />
        <Stat label="Véhicules publiés" value="214" hint="dont 61 d’agences" />
      </div>

      <Panel title="Files de travail">
        <ul className="flex flex-col">
          {queues.map(({ label, count, href, tone, oldest }) => (
            <li key={label} className="border-t border-default first:border-t-0">
              <Link href={href} className="flex items-center gap-3 py-3 hover:text-brand">
                <span className="flex flex-1 flex-col">
                  <span className="text-small font-medium">{label}</span>
                  <span className="text-caption text-secondary">{oldest}</span>
                </span>
                <Badge tone={tone}>{count}</Badge>
                <Icon name="chevron" className="size-4 text-secondary" />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Alertes">
        <ul className="flex flex-col gap-2">
          {alerts.map((alert) => (
            <li
              key={alert}
              className="flex items-start gap-2 rounded-md bg-danger-subtle px-3 py-2 text-small text-danger"
            >
              <Icon name="alert" className="mt-0.5 size-4" />
              {alert}
            </li>
          ))}
        </ul>
      </Panel>
    </AccountFrame>
  );
}
