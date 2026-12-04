import { NextResponse } from 'next/server';
import { buildCsp } from '@/lib/csp';

// La politique de contenu est posée à chaque requête, et non dans next.config.ts (figé à la compilation) :
// l'origine du stockage (FILES_ORIGIN) change entre la recette et la production, avec la même image.
const csp = buildCsp({
  development: process.env.NODE_ENV === 'development',
  filesOrigin: process.env.FILES_ORIGIN,
});

export function proxy() {
  const response = NextResponse.next();
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  // Pages seulement : l'API, les fichiers compilés et l'icône n'en ont pas besoin.
  matcher: ['/((?!api/|_next/static|_next/image|icon.svg).*)'],
};
