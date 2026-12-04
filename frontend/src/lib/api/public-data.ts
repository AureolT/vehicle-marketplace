import { cacheLife } from 'next/cache';
import type { components, paths } from './schema';
import { type City, serverApi } from './server';

// Données des pages publiques gardées un court moment par le serveur du site (tâche 10.8,
// documentation/PERFORMANCES.md) : mêmes réponses pour tous les visiteurs, aucun cookie envoyé à l'API.
// Une API injoignable ou en erreur 5xx n'est jamais gardée : l'erreur remonte et la page affiche son
// repli habituel ; les réponses 4xx (annonce introuvable, dates refusées) sont gardées comme les autres.
//
// Durées (secondes) : `revalidate` sert la réponse gardée puis la rafraîchit en arrière-plan,
// `expire` la retire. Les appels se font après `connection()` ou la lecture des paramètres de la page :
// rien n'est calculé à la compilation.
const SHORT = { stale: 30, revalidate: 30, expire: 120 };
const MEDIUM = { stale: 60, revalidate: 60, expire: 300 };
const LONG = { stale: 60, revalidate: 300, expire: 3600 };

type ApiError = components['schemas']['ErrorResponse'];
export type Cached<T> = { data: T; error?: undefined } | { data?: undefined; error: ApiError };

class UnavailableApi extends Error {}

function settle<T>(result: { data?: T; error?: unknown; response: Response }): Cached<T> {
  if (result.data !== undefined) return { data: result.data };
  if (result.response.status >= 500) throw new UnavailableApi(`API : ${result.response.status}`);
  return { error: result.error as ApiError };
}

export type ListingQuery = paths['/api/v1/listings']['get']['parameters']['query'];
export type ListingDetailQuery = NonNullable<
  paths['/api/v1/listings/{id}']['get']['parameters']['query']
>;

export async function cachedCities() {
  'use cache';
  cacheLife(LONG);
  return settle(await serverApi.GET('/api/v1/cities'));
}

async function fetchListings(query: ListingQuery) {
  return settle(await serverApi.GET('/api/v1/listings', { params: { query } }));
}

async function cachedListingsWithoutDates(query: ListingQuery) {
  'use cache';
  cacheLife(SHORT);
  return fetchListings(query);
}

async function fetchListing(id: string, query: ListingDetailQuery) {
  return settle(await serverApi.GET('/api/v1/listings/{id}', { params: { path: { id }, query } }));
}

async function cachedListingWithoutDates(id: string, query: ListingDetailQuery) {
  'use cache';
  cacheLife(MEDIUM);
  return fetchListing(id, query);
}

// Avec des dates, la réponse (prix, disponibilité) est propre à la demande : presque jamais réutilisée,
// elle n'est pas gardée. Sans dates (accueil, parcours d'une ville, fiche), elle l'est.
export async function cachedListings(query: ListingQuery) {
  return query.startsOn ? fetchListings(query) : cachedListingsWithoutDates(query);
}

export async function cachedListing(id: string, query: ListingDetailQuery) {
  return query.startsOn ? fetchListing(id, query) : cachedListingWithoutDates(id, query);
}

export async function cachedAvailability(id: string) {
  'use cache';
  cacheLife(SHORT);
  return settle(
    await serverApi.GET('/api/v1/vehicles/{id}/availability', { params: { path: { id } } }),
  );
}

export async function cachedProfile(kind: 'owner' | 'agency', id: string) {
  'use cache';
  cacheLife(MEDIUM);
  const path = { id };
  return settle(
    kind === 'owner'
      ? await serverApi.GET('/api/v1/profiles/owners/{id}', { params: { path } })
      : await serverApi.GET('/api/v1/profiles/agencies/{id}', { params: { path } }),
  );
}

// Repli commun : une API injoignable donne « pas de données », sans faire échouer la page.
export async function orUnavailable<T>(load: Promise<Cached<T>>): Promise<Cached<T> | null> {
  return load.catch(() => null);
}

// Villes du formulaire de recherche ; liste vide si l'API ne répond pas.
export async function loadCities(): Promise<City[]> {
  const result = await orUnavailable(cachedCities());
  return result?.data ?? [];
}
