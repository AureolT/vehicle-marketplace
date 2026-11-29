import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { formatFcfa } from '@/lib/vehicles';
import { booking, featured as v } from '../../_components/data';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Badge, Panel, PhotoPlaceholder, PriceLines } from '../../_components/ui';

export const metadata: Metadata = { title: 'État des lieux de retour' };

const readings = [
  {
    label: 'Kilométrage',
    before: '84 312 km',
    after: '85 498 km',
    note: '1 186 km sur 1 400 inclus',
    ok: true,
  },
  { label: 'Carburant', before: '3/4', after: '3/4', note: 'Identique', ok: true },
  { label: 'Propreté', before: 'Propre', after: 'Propre', note: 'Identique', ok: true },
];

const views = ['Avant', 'Arrière', 'Côté droit', 'Intérieur avant'];
const retained = 25_000;

export default function ReturnReviewMockup() {
  return (
    <AccountFrame space="renter" active="Mes réservations">
      <PageHeading
        title="État des lieux de retour"
        intro={`${v.make} ${v.model} · rendue le sam. 19 déc. à 9 h 12`}
        back={{ href: '/maquettes/locations/detail', label: 'Retour à la réservation' }}
      />
      <div className="flex flex-wrap gap-2">
        <Badge tone="success">Signé par {booking.owner}</Badge>
        <Badge tone="accent">En attente de votre réponse</Badge>
      </div>

      <Panel title="Relevés">
        <ul className="flex flex-col">
          {readings.map(({ label, before, after, note, ok }) => (
            <li
              key={label}
              className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-default py-3 first:border-t-0 first:pt-0 sm:grid-cols-[8rem_1fr_auto]"
            >
              <span className="text-small font-medium">{label}</span>
              <span className="text-small text-secondary max-sm:col-span-2 max-sm:row-start-2">
                {before} → <span className="text-primary">{after}</span>
              </span>
              <span className="flex items-center gap-1 text-caption text-success sm:justify-end">
                {ok && <Icon name="check" className="size-3.5" />}
                {note}
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Comparer les photos">
        <ul className="flex flex-col gap-4">
          {views.map((label, index) => (
            <li key={label} className="flex flex-col gap-2">
              <span className="flex items-center justify-between text-small font-medium">
                {label}
                {label === 'Côté droit' && <Badge tone="danger">Nouveau dégât</Badge>}
              </span>
              <div className="grid grid-cols-2 gap-2">
                <figure className="flex flex-col gap-1">
                  <PhotoPlaceholder label={`${label}, départ`} tone={index} />
                  <figcaption className="text-caption text-secondary">
                    Départ · 12/12 9 h 0{index}
                  </figcaption>
                </figure>
                <figure className="flex flex-col gap-1">
                  <PhotoPlaceholder
                    label={`${label}, retour`}
                    tone={index}
                    className={
                      label === 'Côté droit'
                        ? 'ring-2 ring-[var(--color-border-danger)]'
                        : undefined
                    }
                  />
                  <figcaption className="text-caption text-secondary">
                    Retour · 19/12 9 h 1{index}
                  </figcaption>
                </figure>
              </div>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Dégât signalé par le propriétaire">
        <div className="flex flex-col gap-1">
          <p className="text-body font-medium">Rayure de 15 cm sur la portière arrière droite</p>
          <p className="text-small text-secondary">
            Absente de l’état des lieux de départ. Devis du carrossier joint :{' '}
            {formatFcfa(retained)}.
          </p>
        </div>
        <span className="text-small font-medium text-brand">Voir le devis (PDF)</span>
      </Panel>

      <Panel title="Votre caution">
        <PriceLines
          lines={[
            { label: 'Caution versée', amount: booking.deposit },
            { label: 'Retenue demandée', amount: -retained, tone: 'danger' },
          ]}
          total={booking.deposit - retained}
          totalLabel="Restitué si vous acceptez"
        />
      </Panel>

      <div className="flex flex-col gap-3">
        <Link href="/maquettes/avis" className={buttonClasses({ fullWidth: true })}>
          J’accepte et je signe
        </Link>
        <Link
          href="/maquettes/litige/nouveau"
          className={buttonClasses({ variant: 'secondary', fullWidth: true })}
        >
          Je conteste la retenue
        </Link>
        <p className="text-center text-caption text-secondary">
          Si vous contestez, {formatFcfa(booking.deposit - retained)} vous sont rendus tout de suite
          ; les {formatFcfa(retained)} restent bloqués jusqu’à la décision de Dohoun.
        </p>
      </div>
    </AccountFrame>
  );
}
