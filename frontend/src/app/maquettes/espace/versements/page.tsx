import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { cx } from '@/lib/cx';
import { formatFcfa } from '@/lib/vehicles';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Badge, Panel, Stat } from '../../_components/ui';

export const metadata: Metadata = { title: 'Versements' };

const payouts = [
  {
    date: '28 nov.',
    ref: 'DOH-7KQ2-A1',
    label: 'Land Cruiser Prado · Serge T.',
    gross: 300_000,
    net: 270_000,
    status: 'Versé',
  },
  {
    date: '25 nov.',
    ref: 'DOH-3PL9-C4',
    label: 'Toyota RAV4 · Nadège H.',
    gross: 160_000,
    net: 144_000,
    status: 'Versé',
  },
  {
    date: '22 nov.',
    ref: 'LIT-0039',
    label: 'Retenue après litige · RAV4',
    gross: -25_000,
    net: -25_000,
    status: 'Retenue',
  },
  {
    date: '19 nov.',
    ref: 'DOH-8XC1-B7',
    label: 'Toyota RAV4 · Aïcha B.',
    gross: 120_000,
    net: 108_000,
    status: 'Versé',
  },
];

export default function PayoutsMockup() {
  return (
    <AccountFrame space="agency" active="Versements">
      <PageHeading
        title="Versements"
        intro="Chaque location est versée automatiquement au départ, commission déduite. Visible par le titulaire uniquement."
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Versé en novembre" value={formatFcfa(1_240_000)} />
        <Stat
          label="À venir (départs confirmés)"
          value={formatFcfa(482_000)}
          hint="5 réservations"
        />
        <Stat label="Solde" value={formatFcfa(0)} hint="Aucune retenue en attente" />
      </div>

      <Panel title="Compte de versement" action={<Badge tone="success">Vérifié</Badge>}>
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-md bg-accent-subtle">
            <Icon name="wallet" />
          </span>
          <span className="flex flex-1 flex-col">
            <span className="text-body font-medium">MTN Mobile Money · +229 01 97 •• •• 45</span>
            <span className="text-small text-secondary">Au nom de Houénou Auto SARL</span>
          </span>
        </div>
        <p className="text-caption text-secondary">
          Pour votre sécurité, tout changement est confirmé par un code SMS et signalé par e-mail.
        </p>
        <Button variant="secondary" size="sm" className="self-start">
          Changer de compte
        </Button>
      </Panel>

      <Panel
        title="Historique"
        action={
          <Button variant="ghost" size="sm">
            <Icon name="document" className="size-4" />
            Relevé de novembre
          </Button>
        }
      >
        <ul className="flex flex-col">
          {payouts.map(({ date, ref, label, gross, net, status }) => (
            <li
              key={ref}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-default py-3 first:border-t-0 first:pt-0"
            >
              <span className="flex flex-col">
                <span className="text-small font-medium">{label}</span>
                <span className="text-caption text-secondary">
                  {date} · {ref}
                  {gross > 0 &&
                    ` · brut ${formatFcfa(gross)}, commission ${formatFcfa(gross - net)}`}
                </span>
              </span>
              <span className="flex flex-col items-end gap-1">
                <span className={cx('text-small font-semibold', net < 0 && 'text-danger')}>
                  {net < 0 ? `− ${formatFcfa(-net)}` : formatFcfa(net)}
                </span>
                <Badge tone={net < 0 ? 'danger' : 'success'}>{status}</Badge>
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </AccountFrame>
  );
}
