import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ListingCard } from '@/components/listings/listing-card';
import { SearchForm } from '@/components/listings/search-form';
import { FormAlert } from '@/components/ui/form-alert';
import { cachedListings, loadCities, orUnavailable } from '@/lib/api/public-data';
import { dayLabel } from '@/lib/calendar';
import {
  CATEGORY_VALUES,
  type RawParams,
  readSearch,
  type SearchState,
  toApiQuery,
  toSearchHref,
} from '@/lib/listing-search';
import { categoryLabels } from '@/lib/vehicles';

export const metadata: Metadata = { title: 'Rechercher un véhicule' };

const checkbox = 'size-4 accent-[var(--color-bg-brand)]';

function Filters({ state }: { state: SearchState }) {
  return (
    <form
      action="/recherche"
      method="get"
      aria-label="Filtres"
      className="flex flex-col gap-5 rounded-lg border border-default bg-surface p-4"
    >
      <input type="hidden" name="ville" value={state.city} />
      {state.startsOn && state.endsOn && (
        <>
          <input type="hidden" name="debut" value={state.startsOn} />
          <input type="hidden" name="fin" value={state.endsOn} />
        </>
      )}
      {state.driver && (
        <input type="hidden" name="chauffeur" value={state.driver === 'with' ? 'avec' : 'sans'} />
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-small font-medium">Catégorie</legend>
        {CATEGORY_VALUES.map((category) => (
          <label key={category} className="flex items-center gap-2 text-small">
            <input
              type="checkbox"
              name="categorie"
              value={category}
              defaultChecked={state.categories.includes(category)}
              className={checkbox}
            />
            {categoryLabels[category]}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-small font-medium">Boîte de vitesses</legend>
        {[
          { value: '', label: 'Indifférent', checked: !state.transmission },
          { value: 'auto', label: 'Automatique', checked: state.transmission === 'AUTOMATIC' },
          { value: 'manuelle', label: 'Manuelle', checked: state.transmission === 'MANUAL' },
        ].map((option) => (
          <label key={option.label} className="flex items-center gap-2 text-small">
            <input
              type="radio"
              name="boite"
              value={option.value}
              defaultChecked={option.checked}
              className={checkbox}
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1.5 text-small font-medium">
        Places au minimum
        <input
          type="number"
          name="places"
          min={1}
          max={60}
          inputMode="numeric"
          defaultValue={state.minSeats}
          className="h-10 rounded-md border border-strong bg-surface px-3 text-body font-normal"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-small font-medium">
        Budget par jour (FCFA)
        <input
          type="number"
          name="budget"
          min={1000}
          step={1000}
          inputMode="numeric"
          defaultValue={state.maxDailyPrice}
          className="h-10 rounded-md border border-strong bg-surface px-3 text-body font-normal"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-small font-medium">
        Trier par
        <select
          name="tri"
          defaultValue={state.sort}
          className="h-10 rounded-md border border-strong bg-surface px-3 text-body font-normal"
        >
          <option value="prix">Prix croissant</option>
          <option value="prix-desc">Prix décroissant</option>
          <option value="recent">Dernières publiées</option>
        </select>
      </label>
      <button
        type="submit"
        className="h-10 rounded-md bg-brand px-4 text-small font-medium text-on-brand hover:bg-brand-hover"
      >
        Appliquer
      </button>
    </form>
  );
}

async function Results({ searchParams }: { searchParams: Promise<RawParams> }) {
  // Rendu à chaque requête : les données viennent d'un cache court, les dates du jour sont calculées ici.
  await connection();
  const [cities, state] = await Promise.all([
    loadCities(),
    searchParams.then((p) => readSearch(p)),
  ]);
  const city = cities.find((item) => item.slug === state.city);
  const result = await orUnavailable(cachedListings(toApiQuery(state)));
  const page = result?.data;
  const problem = result?.error
    ? String(
        Array.isArray(result.error.message) ? result.error.message[0] : result.error.message,
      ).replace(/^\w+: /, '')
    : null;
  const pages = page ? Math.ceil(page.total / page.pageSize) : 0;
  const dates =
    state.startsOn && state.endsOn ? { startsOn: state.startsOn, endsOn: state.endsOn } : undefined;

  return (
    <>
      <SearchForm compact cities={cities} state={state} />
      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <aside>
          <Filters state={state} />
        </aside>
        <section aria-labelledby="resultats" className="flex flex-col gap-4">
          <div>
            <h1 id="resultats" className="text-h2">
              {page
                ? `${page.total} véhicule${page.total > 1 ? 's' : ''} à ${city?.name ?? state.city}`
                : `Véhicules à ${city?.name ?? state.city}`}
            </h1>
            {dates && (
              <p className="text-small text-secondary">
                Du {dayLabel(dates.startsOn)} au {dayLabel(dates.endsOn)}
              </p>
            )}
          </div>
          {problem && <FormAlert>{problem.charAt(0).toUpperCase() + problem.slice(1)}.</FormAlert>}
          {!page && !problem && (
            <FormAlert>La recherche est momentanément indisponible. Réessayez plus tard.</FormAlert>
          )}
          {page && page.data.length === 0 && (
            <p className="rounded-lg border border-default bg-surface p-6 text-body text-secondary">
              Aucun véhicule ne correspond à votre recherche. Essayez d’autres dates ou retirez des
              filtres.
            </p>
          )}
          {page && page.data.length > 0 && (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {page.data.map((listing) => (
                <ListingCard key={listing.id} listing={listing} dates={dates} />
              ))}
            </ul>
          )}
          {pages > 1 && (
            <nav
              aria-label="Pages de résultats"
              className="flex items-center justify-center gap-4 text-small"
            >
              {state.page > 1 && (
                <Link
                  href={toSearchHref(state, { page: state.page - 1 })}
                  className="font-medium text-brand underline underline-offset-4"
                >
                  Page précédente
                </Link>
              )}
              <span className="text-secondary">
                Page {state.page} sur {pages}
              </span>
              {state.page < pages && (
                <Link
                  href={toSearchHref(state, { page: state.page + 1 })}
                  className="font-medium text-brand underline underline-offset-4"
                >
                  Page suivante
                </Link>
              )}
            </nav>
          )}
          <p className="text-center text-small text-secondary">
            Les prix par jour sont hors chauffeur et hors caution. Aucun paiement avant l’accord du
            propriétaire.
          </p>
        </section>
      </div>
    </>
  );
}

export default function SearchPage({ searchParams }: PageProps<'/recherche'>) {
  return (
    // Hauteur d'un écran pendant le chargement : le pied de page ne remonte pas puis ne saute pas.
    <Suspense fallback={<p className="min-h-svh text-body text-secondary">Recherche en cours…</p>}>
      <Results searchParams={searchParams} />
    </Suspense>
  );
}
