import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { vehicles } from '../_components/data';
import { AccountFrame, PageHeading } from '../_components/frames';
import { Icon } from '../_components/icons';
import { Panel, PhotoPlaceholder } from '../_components/ui';

export const metadata: Metadata = { title: 'Laisser un avis' };

const criteria = ['Note générale', 'État du véhicule', 'Ponctualité de la remise', 'Communication'];

function StarInput({ label, value }: { label: string; value: number }) {
  return (
    <fieldset className="flex flex-wrap items-center justify-between gap-2">
      <legend className="float-left text-small font-medium">{label}</legend>
      <span className="flex">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer p-1">
            <input
              type="radio"
              name={label}
              value={n}
              defaultChecked={n === value}
              className="peer sr-only"
            />
            <span className="sr-only">
              {n} étoile{n > 1 ? 's' : ''}
            </span>
            <Icon
              name="star"
              className={
                n <= value
                  ? 'size-7 fill-accent stroke-accent peer-focus-visible:outline-2 peer-focus-visible:outline-focus'
                  : 'size-7 text-disabled peer-focus-visible:outline-2 peer-focus-visible:outline-focus'
              }
            />
          </label>
        ))}
      </span>
    </fieldset>
  );
}

export default function ReviewMockup() {
  const vehicle = vehicles[2]!;
  return (
    <AccountFrame space="renter" active="Mes réservations">
      <PageHeading
        title="Comment s’est passée votre location ?"
        intro="Votre avis aide les autres locataires. Il sera publié en même temps que celui du propriétaire, ou 14 jours après la fin de la location."
      />
      <Panel>
        <div className="flex items-center gap-4">
          <PhotoPlaceholder
            label={`${vehicle.make} ${vehicle.model}`}
            tone={2}
            className="w-20 shrink-0"
          />
          <span className="flex flex-col">
            <span className="text-body font-semibold">
              {vehicle.make} {vehicle.model}
            </span>
            <span className="text-small text-secondary">
              {vehicle.owner} · du 3 au 5 novembre 2026
            </span>
          </span>
        </div>
      </Panel>
      <Panel>
        <div className="flex flex-col gap-3">
          {criteria.map((label, index) => (
            <StarInput key={label} label={label} value={index === 2 ? 4 : 5} />
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="avis" className="text-small font-medium">
            Votre commentaire
          </label>
          <textarea
            id="avis"
            rows={4}
            placeholder="Ce qui vous a plu, ce qui pourrait être amélioré…"
            className="rounded-md border border-strong bg-surface px-4 py-3 text-body placeholder:text-secondary focus-visible:outline-2 focus-visible:outline-focus"
          />
          <p className="text-small text-secondary">
            Restez factuel et courtois. Pas de numéro de téléphone ni d’informations personnelles.
          </p>
        </div>
      </Panel>
      <Button fullWidth>Publier mon avis</Button>
    </AccountFrame>
  );
}
