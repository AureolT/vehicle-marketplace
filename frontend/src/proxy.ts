import { NextResponse } from 'next/server';
import { buildCsp } from '@/lib/csp';
import { indexingAllowed, NO_INDEX } from '@/lib/indexing';

// La politique de contenu est posée à chaque requête, et non dans next.config.ts (figé à la compilation) :
// l'origine du stockage (FILES_ORIGIN) change entre la recette et la production, avec la même image.
const csp = buildCsp({
  development: process.env.NODE_ENV === 'development',
  filesOrigin: process.env.FILES_ORIGIN,
});

// Bêta fermée : aucune page dans les moteurs de recherche tant que ALLOW_INDEXING ne vaut pas « true ».
const noIndex = !indexingAllowed(process.env.ALLOW_INDEXING);

export function proxy() {
  const response = NextResponse.next();
  response.headers.set('Content-Security-Policy', csp);
  if (noIndex) response.headers.set('X-Robots-Tag', NO_INDEX);
  return response;
}

export const config = {
  // Pages seulement : l'API, les fichiers compilés et l'icône n'en ont pas besoin.
  matcher: ['/((?!api/|_next/static|_next/image|icon.svg).*)'],
};
