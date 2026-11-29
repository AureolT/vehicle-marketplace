import type { Metadata } from 'next';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { AccountFrame, PageHeading } from '../../_components/frames';
import { Icon } from '../../_components/icons';
import { Panel } from '../../_components/ui';

export const metadata: Metadata = { title: 'Réglages' };

const delays = [
  { label: 'Réponse du propriétaire', value: '24', unit: 'heures' },
  { label: 'Paiement après l’accord', value: '12', unit: 'heures' },
  { label: 'Annulation gratuite avant le départ', value: '48', unit: 'heures' },
  { label: 'Part retenue après ce délai', value: '50', unit: '% du prix' },
  { label: 'Publication d’un avis sans réponse', value: '14', unit: 'jours' },
];

const cities = [
  ['Cotonou', 128],
  ['Abomey-Calavi', 41],
  ['Porto-Novo', 23],
  ['Parakou', 9],
  ['Ouidah', 6],
  ['Bohicon', 4],
  ['Natitingou', 2],
  ['Lokossa', 1],
  ['Djougou', 0],
  ['Kandi', 0],
] as const;

export default function SettingsMockup() {
  return (
    <AccountFrame space="admin" active="Réglages">
      <PageHeading title="Réglages" intro="Bénin · franc CFA (XOF)" />
      <p className="flex items-start gap-2 rounded-md bg-info-subtle px-4 py-3 text-small text-info">
        <Icon name="shield" className="mt-0.5 size-4" />
        Les changements s’appliquent aux nouvelles réservations uniquement et sont inscrits au
        journal d’audit.
      </p>

      <Panel title="Commission">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Agences"
            inputMode="numeric"
            defaultValue="10"
            hint="En % du prix de la location"
          />
          <TextField
            label="Particuliers"
            inputMode="numeric"
            defaultValue="10"
            hint="En % du prix de la location"
          />
        </div>
      </Panel>

      <Panel title="Délais et annulation">
        <ul className="flex flex-col">
          {delays.map(({ label, value, unit }, index) => (
            <li
              key={label}
              className="flex items-center justify-between gap-4 border-t border-default py-3 first:border-t-0 first:pt-0"
            >
              <label htmlFor={`delai-${index}`} className="text-small">
                {label}
              </label>
              <span className="flex items-center gap-2">
                <input
                  id={`delai-${index}`}
                  inputMode="numeric"
                  defaultValue={value}
                  className="h-10 w-16 rounded-md border border-strong bg-surface px-3 text-right text-body focus-visible:outline-2 focus-visible:outline-focus"
                />
                <span className="w-20 text-caption text-secondary">{unit}</span>
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel
        title="Villes"
        action={
          <Button variant="secondary" size="sm">
            Ajouter une ville
          </Button>
        }
      >
        <ul className="grid gap-x-6 sm:grid-cols-2">
          {cities.map(([city, count]) => (
            <li
              key={city}
              className="flex items-center justify-between gap-2 border-b border-default py-2.5"
            >
              <label className="flex items-center gap-2 text-small">
                <input
                  type="checkbox"
                  defaultChecked
                  className="size-4 accent-[var(--color-bg-brand)]"
                />
                {city}
              </label>
              <span className="text-caption text-secondary">
                {count} annonce{count > 1 ? 's' : ''}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-caption text-secondary">
          Une ville décochée n’est plus proposée pour les nouvelles annonces.
        </p>
      </Panel>

      <Button className="self-start">Enregistrer les réglages</Button>
    </AccountFrame>
  );
}
