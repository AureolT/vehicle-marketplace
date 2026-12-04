// Indexation par les moteurs de recherche (CU-BETA-01). Pendant la bêta fermée, aucune page ne doit
// apparaître dans les résultats : en-tête `X-Robots-Tag` sur chaque page (proxy.ts) et robots.txt qui
// ferme tout. ALLOW_INDEXING=true à l'ouverture, sans recompiler l'image.

export const NO_INDEX = 'noindex, nofollow';

export const indexingAllowed = (value: string | undefined) => value === 'true';

// Pages privées ou de travail, jamais utiles dans un moteur de recherche.
const PRIVATE_PATHS = [
  '/compte',
  '/connexion',
  '/inscription',
  '/mot-de-passe-oublie',
  '/desinscription',
  '/maquettes',
  '/design-system',
];

export function robotsTxt(allowed: boolean): string {
  const rules = allowed
    ? ['User-agent: *', 'Allow: /', ...PRIVATE_PATHS.map((path) => `Disallow: ${path}`)]
    : ['User-agent: *', 'Disallow: /'];
  return `${rules.join('\n')}\n`;
}
