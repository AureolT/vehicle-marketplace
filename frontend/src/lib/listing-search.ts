import type { paths } from '@/lib/api/schema';

export type ApiSearchQuery = NonNullable<paths['/api/v1/listings']['get']['parameters']['query']>;
export type RawParams = Record<string, string | string[] | undefined>;

export const CATEGORY_VALUES = [
  'CITY_CAR',
  'SEDAN',
  'SUV',
  'FOUR_BY_FOUR',
  'PICKUP',
  'MINIBUS',
  'VAN',
] as const;

const SORTS = { prix: 'price_asc', 'prix-desc': 'price_desc', recent: 'recent' } as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const all = (value: string | string[] | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];
const positiveInt = (value: string | undefined) =>
  value && /^\d+$/.test(value) ? Number(value) : undefined;

export interface SearchState {
  city: string;
  startsOn?: string;
  endsOn?: string;
  driver?: 'with' | 'without';
  categories: (typeof CATEGORY_VALUES)[number][];
  transmission?: 'MANUAL' | 'AUTOMATIC';
  minSeats?: number;
  maxDailyPrice?: number;
  sort: keyof typeof SORTS;
  page: number;
}

// Les paramètres de l'adresse sont en français (« /recherche?ville=cotonou&debut=… ») ; les valeurs
// inconnues sont ignorées plutôt que de produire une erreur pour la personne qui cherche.
export function readSearch(params: RawParams, defaultCity = 'cotonou'): SearchState {
  const startsOn = first(params.debut);
  const endsOn = first(params.fin);
  const datesOk = startsOn && endsOn && DAY.test(startsOn) && DAY.test(endsOn);
  const driver = first(params.chauffeur);
  const transmission = first(params.boite);
  const sort = first(params.tri);
  return {
    city: first(params.ville)?.match(/^[a-z0-9-]+$/) ? first(params.ville)! : defaultCity,
    ...(datesOk ? { startsOn, endsOn } : {}),
    ...(driver === 'avec' ? { driver: 'with' } : driver === 'sans' ? { driver: 'without' } : {}),
    categories: all(params.categorie).filter((value): value is SearchState['categories'][number] =>
      (CATEGORY_VALUES as readonly string[]).includes(value),
    ),
    ...(transmission === 'auto'
      ? { transmission: 'AUTOMATIC' }
      : transmission === 'manuelle'
        ? { transmission: 'MANUAL' }
        : {}),
    ...(positiveInt(first(params.places)) ? { minSeats: positiveInt(first(params.places)) } : {}),
    ...(positiveInt(first(params.budget))
      ? { maxDailyPrice: positiveInt(first(params.budget)) }
      : {}),
    sort: sort && sort in SORTS ? (sort as SearchState['sort']) : 'prix',
    page: Math.min(Math.max(positiveInt(first(params.page)) ?? 1, 1), 50),
  };
}

export function toApiQuery(state: SearchState): ApiSearchQuery {
  return {
    city: state.city,
    ...(state.startsOn && state.endsOn ? { startsOn: state.startsOn, endsOn: state.endsOn } : {}),
    ...(state.driver ? { driver: state.driver } : {}),
    ...(state.categories.length > 0 ? { category: state.categories.join(',') } : {}),
    ...(state.transmission ? { transmission: state.transmission } : {}),
    ...(state.minSeats ? { minSeats: state.minSeats } : {}),
    ...(state.maxDailyPrice ? { maxDailyPrice: state.maxDailyPrice } : {}),
    sort: SORTS[state.sort],
    page: state.page,
  };
}

export function toSearchHref(state: SearchState, changes: Partial<SearchState> = {}): string {
  const next = { ...state, ...changes };
  const params = new URLSearchParams({ ville: next.city });
  if (next.startsOn && next.endsOn) {
    params.set('debut', next.startsOn);
    params.set('fin', next.endsOn);
  }
  if (next.driver) params.set('chauffeur', next.driver === 'with' ? 'avec' : 'sans');
  for (const category of next.categories) params.append('categorie', category);
  if (next.transmission)
    params.set('boite', next.transmission === 'AUTOMATIC' ? 'auto' : 'manuelle');
  if (next.minSeats) params.set('places', String(next.minSeats));
  if (next.maxDailyPrice) params.set('budget', String(next.maxDailyPrice));
  if (next.sort !== 'prix') params.set('tri', next.sort);
  if (next.page > 1) params.set('page', String(next.page));
  return `/recherche?${params.toString()}`;
}
