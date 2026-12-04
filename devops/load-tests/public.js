// Test de charge des parcours publics (documentation/PERFORMANCES.md) : recherche, fiche d'un véhicule,
// villes et accueil, à débit constant. Lancé avec k6 dans Docker, sur le réseau de la pile (sans passer
// par Caddy, dont les limites par visiteur couperaient le test) :
//   docker run --rm -i --network <réseau> -e TARGET=api -e BASE_URL=http://api:4000 \
//     grafana/k6:2.4.0 run - < public.js
// Variables : TARGET (api ou site), BASE_URL, RATE (requêtes par seconde, 50), DURATION (2m).
import http from 'k6/http';
import { check } from 'k6';

const TARGET = __ENV.TARGET || 'api';
const BASE_URL = (__ENV.BASE_URL || (TARGET === 'api' ? 'http://localhost:4000' : 'http://localhost:3000')).replace(/\/$/, '');
const RATE = Number(__ENV.RATE || 50);
const DURATION = __ENV.DURATION || '2m';

// Cibles (documentation/MISE_EN_PRODUCTION.md) : recherche et fiche en moins de 300 ms au 95e centile
// côté API à 50 requêtes par seconde. Pages du site : 1 s au 95e centile (rendu serveur, hors réseau).
const LIMIT_MS = TARGET === 'api' ? 300 : 1000;

export const options = {
  scenarios: {
    public: {
      executor: 'constant-arrival-rate',
      rate: RATE,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: Math.max(20, RATE),
      maxVUs: RATE * 6,
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{kind:search}': [`p(95)<${LIMIT_MS}`],
    'http_req_duration{kind:detail}': [`p(95)<${LIMIT_MS}`],
    'http_req_duration{kind:home}': [`p(95)<${LIMIT_MS}`],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

// Villes : Cotonou reçoit la plupart des recherches, comme pendant la bêta.
const CITIES = ['cotonou', 'cotonou', 'cotonou', 'cotonou', 'abomey-calavi', 'porto-novo', 'parakou', 'ouidah'];
const CATEGORIES = ['CITY_CAR', 'SEDAN', 'SUV', 'FOUR_BY_FOUR', 'PICKUP'];
const SORTS = ['price_asc', 'price_asc', 'recent', 'price_desc'];
const SITE_SORTS = { price_asc: 'prix', price_desc: 'prix-desc', recent: 'recent' };

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const isoDay = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

function stay() {
  if (Math.random() < 0.5) return null;
  // Dates que toutes les annonces de seed.sql acceptent : préavis de 2 jours au plus, 3 à 30 jours.
  const start = 3 + Math.floor(Math.random() * 50);
  return { start: isoDay(start), end: isoDay(start + 2 + Math.floor(Math.random() * 6)) };
}

// Annonces visibles, relevées une fois avant le test (les trois premières pages de Cotonou).
export function setup() {
  // Le site relaie /api vers l'API : la même adresse sert dans les deux cas.
  const api = BASE_URL;
  const ids = [];
  for (let page = 1; page <= 3; page += 1) {
    const response = http.get(`${api}/api/v1/listings?city=cotonou&sort=recent&page=${page}`);
    if (response.status !== 200) break;
    ids.push(...response.json('data').map((listing) => listing.id));
  }
  if (ids.length === 0) throw new Error(`Aucune annonce visible sur ${api} : lancer seed.sql d'abord`);
  return { ids };
}

function apiRequest(ids) {
  const roll = Math.random();
  const dates = stay();
  if (roll < 0.45) {
    const query = [`city=${pick(CITIES)}`, `sort=${pick(SORTS)}`, `page=${1 + Math.floor(Math.random() * 3)}`];
    if (dates) query.push(`startsOn=${dates.start}`, `endsOn=${dates.end}`);
    if (Math.random() < 0.3) query.push(`category=${pick(CATEGORIES)}`);
    if (Math.random() < 0.2) query.push('transmission=AUTOMATIC');
    return { kind: 'search', url: `/api/v1/listings?${query.join('&')}` };
  }
  if (roll < 0.85) {
    const query = dates ? `?startsOn=${dates.start}&endsOn=${dates.end}` : '';
    return { kind: 'detail', url: `/api/v1/listings/${pick(ids)}${query}` };
  }
  if (roll < 0.95) return { kind: 'home', url: '/api/v1/listings?city=cotonou&sort=recent' };
  return { kind: 'cities', url: '/api/v1/cities' };
}

function siteRequest(ids) {
  const roll = Math.random();
  const dates = stay();
  if (roll < 0.45) {
    const query = [`ville=${pick(CITIES)}`, `tri=${SITE_SORTS[pick(SORTS)]}`];
    if (dates) query.push(`debut=${dates.start}`, `fin=${dates.end}`);
    if (Math.random() < 0.3) query.push(`categorie=${pick(CATEGORIES)}`);
    return { kind: 'search', url: `/recherche?${query.join('&')}` };
  }
  if (roll < 0.85) {
    const query = dates ? `?debut=${dates.start}&fin=${dates.end}` : '';
    return { kind: 'detail', url: `/vehicules/${pick(ids)}${query}` };
  }
  return { kind: 'home', url: '/' };
}

export default function ({ ids }) {
  const { kind, url } = TARGET === 'api' ? apiRequest(ids) : siteRequest(ids);
  const response = http.get(`${BASE_URL}${url}`, { tags: { kind, name: kind } });
  check(response, { 'statut 200': (r) => r.status === 200 });
}
