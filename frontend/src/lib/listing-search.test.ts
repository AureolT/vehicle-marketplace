import { describe, expect, it } from 'vitest';
import { readSearch, toApiQuery, toSearchHref } from './listing-search';

describe('adresse de recherche', () => {
  it('lit les paramètres en français et les traduit pour l’API', () => {
    const state = readSearch({
      ville: 'parakou',
      debut: '2026-12-12',
      fin: '2026-12-19',
      chauffeur: 'avec',
      categorie: ['SUV', 'PICKUP'],
      boite: 'auto',
      places: '7',
      budget: '40000',
      tri: 'recent',
      page: '2',
    });
    expect(toApiQuery(state)).toEqual({
      city: 'parakou',
      startsOn: '2026-12-12',
      endsOn: '2026-12-19',
      driver: 'with',
      category: 'SUV,PICKUP',
      transmission: 'AUTOMATIC',
      minSeats: 7,
      maxDailyPrice: 40000,
      sort: 'recent',
      page: 2,
    });
  });

  it('ignore les valeurs inconnues plutôt que de produire une erreur', () => {
    const state = readSearch({
      ville: 'Cotonou!',
      debut: '12/12/2026',
      fin: '2026-12-19',
      chauffeur: 'peut-etre',
      categorie: 'BATEAU',
      boite: 'x',
      places: 'beaucoup',
      tri: 'note',
      page: '900',
    });
    expect(toApiQuery(state)).toEqual({ city: 'cotonou', sort: 'price_asc', page: 50 });
  });

  it('reconstruit une adresse lisible, sans les valeurs par défaut', () => {
    const state = readSearch({ ville: 'cotonou', categorie: 'SUV', chauffeur: 'sans' });
    expect(toSearchHref(state)).toBe('/recherche?ville=cotonou&chauffeur=sans&categorie=SUV');
    expect(toSearchHref(state, { page: 3 })).toBe(
      '/recherche?ville=cotonou&chauffeur=sans&categorie=SUV&page=3',
    );
    expect(readSearch(Object.fromEntries(new URLSearchParams('ville=ouidah'))).city).toBe('ouidah');
  });
});
