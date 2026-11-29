import type { Metadata } from 'next';
import { SelectField } from '@/components/ui/select-field';
import { PublicFrame } from '../_components/frames';
import { Icon } from '../_components/icons';
import { SearchForm } from '../_components/search-form';
import { VehicleCard } from '../_components/vehicle-card';
import { vehicles } from '../_components/data';

export const metadata: Metadata = { title: 'Résultats de recherche' };

const categories = ['Citadine', 'Berline', 'SUV', '4×4', 'Pick-up', 'Minibus', 'Utilitaire'];

function Filters() {
  return (
    <form className="flex flex-col gap-5 rounded-lg border border-default bg-surface p-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-small font-medium">Catégorie</legend>
        {categories.map((category) => (
          <label key={category} className="flex items-center gap-2 text-small">
            <input
              type="checkbox"
              name="categorie"
              value={category}
              defaultChecked={category === 'Berline' || category === 'SUV'}
              className="size-4 accent-[var(--color-bg-brand)]"
            />
            {category}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-small font-medium">Budget par jour</legend>
        <input
          type="range"
          min={10_000}
          max={100_000}
          step={5_000}
          defaultValue={50_000}
          aria-label="Budget maximum par jour"
          className="accent-[var(--color-bg-brand)]"
        />
        <span className="text-caption text-secondary">Jusqu’à 50 000 FCFA</span>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-small font-medium">Boîte de vitesses</legend>
        {['Automatique', 'Manuelle'].map((value) => (
          <label key={value} className="flex items-center gap-2 text-small">
            <input
              type="checkbox"
              name="boite"
              value={value}
              defaultChecked
              className="size-4 accent-[var(--color-bg-brand)]"
            />
            {value}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-small font-medium">Proposé par</legend>
        {['Particuliers', 'Agences'].map((value) => (
          <label key={value} className="flex items-center gap-2 text-small">
            <input
              type="checkbox"
              name="loueur"
              value={value}
              defaultChecked
              className="size-4 accent-[var(--color-bg-brand)]"
            />
            {value}
          </label>
        ))}
      </fieldset>
    </form>
  );
}

export default function SearchMockup() {
  return (
    <PublicFrame wide>
      <SearchForm compact />
      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <aside aria-label="Filtres" className="max-lg:hidden">
          <Filters />
        </aside>
        <section aria-labelledby="resultats" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 id="resultats" className="text-h2">
                {vehicles.length} véhicules à Cotonou
              </h1>
              <p className="text-small text-secondary">Du 12 au 19 décembre · 7 jours</p>
            </div>
            <div className="flex items-end gap-2">
              <button
                type="button"
                className="flex h-10 items-center gap-2 rounded-md border border-strong bg-surface px-3 text-small font-medium lg:hidden"
              >
                <Icon name="filter" className="size-4" />
                Filtres (3)
              </button>
              <SelectField
                label="Trier par"
                hideLabel
                defaultValue="pertinence"
                className="w-44"
                options={[
                  { value: 'pertinence', label: 'Pertinence' },
                  { value: 'prix', label: 'Prix croissant' },
                  { value: 'note', label: 'Mieux notés' },
                ]}
              />
            </div>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {vehicles.map((vehicle, index) => (
              <VehicleCard key={vehicle.id} vehicle={vehicle} index={index} />
            ))}
          </ul>
          <p className="text-center text-small text-secondary">
            Les prix affichés sont par jour, hors chauffeur et hors caution.
          </p>
        </section>
      </div>
    </PublicFrame>
  );
}
