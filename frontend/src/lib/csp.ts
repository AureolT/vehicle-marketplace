// Politique de contenu du site (documentation/SECURITE.md, « Politique de contenu »).
//
// Les scripts sont limités au site, mais les scripts en ligne restent permis : Next.js insère dans la
// page les données de rendu en scripts en ligne, et les pages préparées à la compilation (Cache
// Components) ne peuvent pas porter de nonce. Une politique à nonce a été essayée (tâche 10.3) : tous les
// scripts du site étaient bloqués. Le reste est fermé : aucun script, style ou police d'un autre site,
// échanges réseau vers le site seul, images du site et du stockage des fichiers seulement.

export interface CspOptions {
  // Développement : le rechargement à chaud de Next.js évalue du code.
  development: boolean;
  // Origine des liens signés du stockage (photos, documents), par exemple https://s3.fr-par.scw.cloud.
  filesOrigin?: string;
}

export function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const { origin, protocol } = new URL(url);
    return protocol === 'https:' || protocol === 'http:' ? origin : null;
  } catch {
    return null;
  }
}

export function buildCsp({ development, filesOrigin }: CspOptions): string {
  const files = originOf(filesOrigin);
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${development ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data:${files ? ` ${files}` : ''}`,
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
