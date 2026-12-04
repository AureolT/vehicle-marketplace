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

export type BetaStatus = components['schemas']['BetaStatus'];

export const OPEN_BETA: BetaStatus = { inviteOnly: false, contactEmail: null };

// État de la bêta (CU-BETA-01), gardé une minute : le bandeau est sur chaque page.
let betaCache: { value: BetaStatus; at: number } | null = null;
const BETA_CACHE_MS = 60_000;

export async function loadBetaStatus(): Promise<BetaStatus> {
  if (betaCache && Date.now() - betaCache.at < BETA_CACHE_MS) return betaCache.value;
  const { data } = await serverApi.GET('/api/v1/beta').catch(() => ({ data: undefined }));
  if (!data) return betaCache?.value ?? OPEN_BETA;
  betaCache = { value: data, at: Date.now() };
  return data;
}
