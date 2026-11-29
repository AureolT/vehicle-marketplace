import { buttonClasses } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select-field';
import { TextField } from '@/components/ui/text-field';
import { cx } from '@/lib/cx';
import { cities } from './data';
import { Icon } from './icons';

export function SearchForm({ compact = false }: { compact?: boolean }) {
  return (
    <form
      action="/maquettes/recherche"
      className={cx(
        'grid gap-3 rounded-lg border border-default bg-surface p-4',
        compact ? 'sm:grid-cols-4 sm:items-end' : 'sm:grid-cols-2',
      )}
    >
      <SelectField
        label="Ville"
        name="ville"
        defaultValue="Cotonou"
        options={cities.map((city) => ({ value: city, label: city }))}
      />
      <SelectField
        label="Chauffeur"
        name="chauffeur"
        defaultValue="indifferent"
        options={[
          { value: 'indifferent', label: 'Avec ou sans' },
          { value: 'sans', label: 'Je conduis' },
          { value: 'avec', label: 'Avec chauffeur' },
        ]}
      />
      <TextField label="Début" name="debut" type="date" defaultValue="2026-12-12" />
      <TextField label="Fin" name="fin" type="date" defaultValue="2026-12-19" />
      <button
        type="submit"
        className={cx(
          buttonClasses({ fullWidth: true }),
          compact ? 'sm:col-span-4' : 'sm:col-span-2',
        )}
      >
        <Icon name="search" />
        Rechercher
      </button>
    </form>
  );
}
