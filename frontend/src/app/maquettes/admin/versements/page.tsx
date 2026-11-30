import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { formatFcfa } from '@/lib/vehicles';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Badge, Facts, Panel, Stat } from '../../_components/ui';

export const metadata: Metadata = { title: 'Versements' };

const failed = [
  {
    ref: 'DOH-9QK1-Z2',
    to: 'Houénou Auto',
    amount: 144_000,
    account: 'Moov Money · +229 01 55 •• •• 08',
    error: 'Numéro refusé par l’opérateur (compte inexistant)',
    attempts: '2 tentatives · prochaine à 14 h',
  },
  {
    ref: 'DOH-4RT8-M3',
    to: 'Mireille D.',
    amount: 40_500,
    account: 'MTN Mobile Money · +229 01 97 •• •• 31',
    error: 'Service de l’opérateur indisponible',
    attempts: '1 tentative · prochaine à 11 h 30',
  },
];

export default function AdminPayoutsMockup() {
  return (
    <AccountFrame space="admin" active="Versements">
      <PageHeading
        title="Versements"
        intro="Les versements partent seuls au départ de chaque location. Ici, ceux qui demandent une action."
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Versés aujourd’hui" value="37" hint="2,8 M FCFA" />
        <Stat label="En file" value="4" hint="départs signés" />
        <Stat label="En échec" value="2" hint="action requise" />
        <Stat label="Soldes négatifs" value="1" hint="25 000 FCFA" />
      </div>

      {failed.map(({ ref, to, amount, account, error, attempts }) => (
        <Panel
          key={ref}
          title={`${to} · ${formatFcfa(amount)}`}
          action={<Badge tone="danger">Échec</Badge>}
        >
          <p className="flex items-start gap-2 text-small text-danger">
            <Icon name="alert" className="mt-0.5 size-4" />
            {error}
          </p>
          <Facts
            items={[
              { label: 'Réservation', value: ref },
              { label: 'Compte de versement', value: account },
              { label: 'Relances', value: attempts },
            ]}
          />
          <div className="flex flex-wrap gap-3">
            <Button size="sm">Relancer maintenant</Button>
            <Button variant="secondary" size="sm">
              Prévenir le titulaire
            </Button>
          </div>
        </Panel>
      ))}

      <Panel title="Soldes négatifs" action={<Badge>1</Badge>}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-col">
            <span className="text-small font-medium">Aristide K. · − {formatFcfa(25_000)}</span>
            <span className="text-caption text-secondary">
              Litige LIT-0039 · retenu automatiquement sur ses prochains versements
            </span>
          </span>
          <Badge tone="info">Récupération en cours</Badge>
        </div>
      </Panel>

      <p className="flex items-start gap-2 text-caption text-secondary">
        <Icon name="shield" className="size-4" />
        Un seul versement par réservation : relancer ne peut jamais payer deux fois. Chaque action
        est inscrite au journal d’audit.
      </p>
    </AccountFrame>
  );
}
