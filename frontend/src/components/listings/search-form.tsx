import { buttonClasses } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import type { City } from '@/lib/api/server';
import { todayIso } from '@/lib/calendar';
import { cx } from '@/lib/cx';
import type { SearchState } from '@/lib/listing-search';

// Formulaire HTML ordinaire (méthode GET) : il fonctionne sans JavaScript et la recherche reste dans
// l'adresse, qu'on peut partager ou rouvrir.
export function SearchForm({
  cities,
  state,
  compact = false,
  children,
}: {
  cities: City[];
  state?: Partial<SearchState>;
  compact?: boolean;
  children?: React.ReactNode;
}) {
  const today = todayIso();
  return (
    <form
      action="/recherche"
      method="get"
      role="search"
      aria-label="Rechercher un véhicule"
      className={cx(
        'grid gap-3 rounded-lg border border-default bg-surface p-4 text-primary',
        compact ? 'sm:grid-cols-4 sm:items-end' : 'sm:grid-cols-2',
      )}
    >
      <SelectField
        label="Ville"
        name="ville"
        defaultValue={state?.city ?? cities[0]?.slug}
        options={cities.map((city) => ({ value: city.slug, label: city.name }))}
      />
      <SelectField
        label="Chauffeur"
        name="chauffeur"
        defaultValue={state?.driver === 'with' ? 'avec' : state?.driver === 'without' ? 'sans' : ''}
        options={[
          { value: '', label: 'Avec ou sans' },
          { value: 'sans', label: 'Je conduis' },
          { value: 'avec', label: 'Avec chauffeur' },
        ]}
      />
      <TextField
        label="Début"
        name="debut"
        type="date"
        min={today}
        defaultValue={state?.startsOn}
      />
      <TextField label="Fin" name="fin" type="date" min={today} defaultValue={state?.endsOn} />
      {children}
      <button
        type="submit"
        className={cx(
          buttonClasses({ fullWidth: true }),
          compact ? 'sm:col-span-4' : 'sm:col-span-2',
        )}
      >
        Rechercher
      </button>
    </form>
  );
}
