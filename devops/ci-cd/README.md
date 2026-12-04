# Intégration et livraison continues

Pipelines GitHub Actions : [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) (vérifications) et
[`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml) (livraison, voir plus bas).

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
| `images`  | Construction des images `api`, `migrate`, `site`, `caddy` et `backup`, puis la pile lancée derrière le serveur frontal et vérifiée en HTTPS (recette protégée par mot de passe), sauvegarde de la base et des fichiers et restauration vérifiée ([`devops/deployment`](../deployment/README.md)) |

La spécification OpenAPI est publiée comme **artefact `openapi`** (conservé 30 jours), téléchargeable
depuis la page de l'exécution dans l'onglet *Actions* de GitHub.

## Livraison

Workflow « Livraison » ([`EXPLOITATION.md`](../../documentation/EXPLOITATION.md#livrer)) :

| Déclencheur | Version | Cible |
| --- | --- | --- |
| CI réussie après un push sur `develop` (`workflow_run`) | `develop-<commit>` | Recette |
| Tag `vX.Y.Z` désignant un commit de `main` | `X.Y.Z` | Production (images analysées par Trivy d'abord), puis serveur frontal |

Jobs : `prepare` (version et cible), `images` (construction et publication dans `ghcr.io`, jeton du
workflow avec `packages: write`), `deploy` (SSH vers `dohoun-deploy`, environnement GitHub `recette` ou
`production`, puis contrôle de santé). Sans la variable `DEPLOY_HOST`, `deploy` est sauté.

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
- Jeton GitHub en lecture seule (`permissions: contents: read`) ; seul le job `images` de la livraison écrit
  dans le registre (`packages: write`).
- Clé SSH de déploiement limitée à `dohoun-deploy` sur le serveur (commande imposée), effacée du runner
  après usage ; empreinte du serveur fixée (`DEPLOY_KNOWN_HOSTS`). La production passe par l'environnement
  GitHub `production` (relecteur obligatoire).
- La base PostgreSQL de la CI est éphémère : ses identifiants ne protègent rien et ne sont pas des secrets.
- Télémétrie Next.js désactivée (`NEXT_TELEMETRY_DISABLED=1`).

## Mettre à jour une action

Relever la dernière version et son empreinte, puis remplacer le SHA et le commentaire :

```bash
gh api repos/actions/checkout/releases/latest --jq .tag_name
gh api repos/actions/checkout/commits/<tag> --jq .sha
```
