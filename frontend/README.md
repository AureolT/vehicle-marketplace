# Frontend — Application web Dohoun

Application **Next.js 16** (App Router, React 19, TypeScript), mobile-first et économe en données.

## Stack

| Élément   | Choix                                                                |
| --------- | -------------------------------------------------------------------- |
| Framework | Next.js 16 (App Router, Turbopack, Cache Components)                 |
| Style     | Tailwind CSS 4                                                       |
| Qualité   | ESLint 9 (`eslint-config-next`), Prettier + tri des classes Tailwind |
| Tests     | Vitest 4, Testing Library, happy-dom                                 |

## Démarrage

```bash
# depuis la racine du dépôt
pnpm install
pnpm dev:frontend        # http://localhost:3000
```

Le backend écoute aussi sur le port 3000 par défaut : pour lancer les deux, démarrer le frontend
avec `pnpm dev:frontend -p 3100`.

## Scripts (`pnpm --filter frontend <script>` ou depuis `frontend/`)

| Script                    | Rôle                                                    |
| ------------------------- | ------------------------------------------------------- |
| `dev`                     | Serveur de développement                                |
| `build` / `start`         | Build de production puis exécution                      |
| `lint`                    | ESLint                                                  |
| `typecheck`               | Génère les types des routes (`next typegen`) puis `tsc` |
| `format` / `format:check` | Prettier (écriture / vérification)                      |
| `test` / `test:watch`     | Tests Vitest (`src/**/*.test.tsx`)                      |

## Conventions

- Routes dans `src/app/` (App Router) ; textes de l'interface en français.
- Mobile-first : styles de base pour mobile, variantes `sm:` / `md:` pour les écrans plus larges.
- Design system : jetons dans `src/app/globals.css` (classes `bg-brand`, `text-secondary`, `text-h1`…), composants dans `src/components/` ; la palette Tailwind par défaut est désactivée. Aperçu : `/design-system` (développement uniquement). Règles : [`designer/design-system/IDENTITE.md`](../designer/design-system/IDENTITE.md).
- Sobriété en données : polices système (aucune police téléchargée), pages statiques quand c'est possible.
  Référence actuelle de la page d'accueil : HTML 2,5 Ko et JS 174 Ko (gzip).
- Tests à côté des composants (`*.test.tsx`), requêtes par rôle accessible (`getByRole`).
- Les types de l'API seront générés depuis `backend/openapi.json` (spécification Swagger).

## Télémétrie

Next.js envoie par défaut des statistiques d'usage anonymes. Elles sont désactivées pour ce projet :
en local avec `pnpm --filter frontend exec next telemetry disable`, en CI avec `NEXT_TELEMETRY_DISABLED=1`.
