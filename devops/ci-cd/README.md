# Intégration continue

Pipeline GitHub Actions : [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml).

## Déclenchement

- Chaque Pull Request vers `develop` ou `main`.
- Chaque push sur `develop` ou `main`.
- Une nouvelle exécution sur la même branche annule la précédente.

## Jobs

| Job       | Étapes                                                                                   |
|-----------|------------------------------------------------------------------------------------------|
| `quality` | installation (`--frozen-lockfile`) → `lint` → `typecheck` → `format:check` → `test` → `build` |
| `e2e`     | PostgreSQL 17 et Redis 7.4 en service → `prisma migrate deploy` → `test:e2e` → export `openapi.json` |
| `browser` | PostgreSQL 17 et Redis 7.4 en service → Chromium → parcours Playwright (`test:browser`) |
| `images`  | Construction des images `api`, `migrate`, `site`, `caddy` et `backup`, puis la pile de production lancée avec Caddy et vérifiée en HTTPS, sauvegarde de la base et des fichiers et restauration vérifiée ([`devops/deployment`](../deployment/README.md)) |

La spécification OpenAPI est publiée comme **artefact `openapi`** (conservé 30 jours), téléchargeable
depuis la page de l'exécution dans l'onglet *Actions* de GitHub.

## Reproduire en local

Les mêmes commandes, depuis la racine du dépôt (infrastructure Docker démarrée pour `test:e2e`) :

```bash
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm format:check && pnpm test && pnpm build
pnpm test:e2e
pnpm --filter backend openapi:export
```

## Sécurité

- Actions tierces épinglées par empreinte de commit (SHA), avec la version en commentaire.
- Jeton GitHub en lecture seule (`permissions: contents: read`).
- La base PostgreSQL de la CI est éphémère : ses identifiants ne protègent rien et ne sont pas des secrets.
- Télémétrie Next.js désactivée (`NEXT_TELEMETRY_DISABLED=1`).

## Mettre à jour une action

Relever la dernière version et son empreinte, puis remplacer le SHA et le commentaire :

```bash
gh api repos/actions/checkout/releases/latest --jq .tag_name
gh api repos/actions/checkout/commits/<tag> --jq .sha
```
