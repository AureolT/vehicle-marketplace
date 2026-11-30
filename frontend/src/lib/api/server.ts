import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

// Appels faits par le serveur du site (pages publiques rendues côté serveur), sans passer par le relais
// /api du navigateur : même adresse que celle du relais (API_URL).
export const serverApi = createClient<paths>({
  baseUrl: process.env.API_URL ?? 'http://localhost:4000',
  fetch: (request) => globalThis.fetch(request, { cache: 'no-store' }),
});

export type ListingSummary = components['schemas']['ListingSummary'];
export type ListingDetail = components['schemas']['ListingDetail'];
export type ListingPage = components['schemas']['ListingPage'];
export type City = components['schemas']['City'];

// Une API momentanément injoignable ne doit pas faire échouer la page : la liste reste simplement vide.
export async function loadCities(): Promise<City[]> {
  const { data } = await serverApi.GET('/api/v1/cities').catch(() => ({ data: undefined }));
  return data ?? [];
}
