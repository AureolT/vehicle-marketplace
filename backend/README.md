# Backend — API Dohoun

API REST **NestJS 12** (TypeScript, ESM), servie sous `/api/v1`.
Monolithe modulaire : un module NestJS par domaine (`auth`, `users`, `vehicles`, `bookings`…).

## Stack

| Élément        | Choix                                                           |
|----------------|-----------------------------------------------------------------|
| Framework      | NestJS 12, Express                                              |
| Base           | PostgreSQL 17 via **Prisma 7** (adaptateur `@prisma/adapter-pg`) |
| Configuration  | `@nestjs/config` + schéma **Zod** validé au démarrage           |
| Santé          | `@nestjs/terminus`                                              |
| Documentation  | `@nestjs/swagger` (OpenAPI 3), schémas Zod publiés tels quels   |
| Tests          | **Vitest** (unitaires + e2e avec Supertest)                     |
| Qualité        | oxlint (lint typé), Prettier                                    |

## Démarrage

Prérequis : l'infrastructure Docker tourne (voir [`devops/docker/README.md`](../devops/docker/README.md)).

```bash
# depuis la racine du dépôt
pnpm install                                     # installe et génère le client Prisma
cp backend/.env.example backend/.env             # identifiants = ceux de devops/docker/.env
cp backend/.env.test.example backend/.env.test
pnpm dev:backend                                 # http://localhost:4000/api/v1 (PORT=4000 dans .env)
```

Vérification : `curl http://localhost:4000/api/v1/health` → `{"status":"ok",…}`.

Documentation interactive : http://localhost:4000/api/docs (conventions : [`documentation/API_DOCUMENTATION.md`](../documentation/API_DOCUMENTATION.md)).

## Scripts (`pnpm --filter backend <script>` ou depuis `backend/`)

| Script            | Rôle                                                   |
|-------------------|--------------------------------------------------------|
| `start:dev`       | Démarrage avec rechargement automatique                |
| `build` / `start:prod` | Compilation dans `dist/` puis exécution           |
| `lint`            | oxlint avec vérification des types                     |
| `format` / `format:check` | Prettier (écriture / vérification)             |
| `test`            | Tests unitaires (`src/**/*.spec.ts`)                   |
| `test:e2e`        | Tests e2e (`test/**/*.e2e-spec.ts`) sur la base de test, migrations appliquées automatiquement |
| `prisma:generate` | Régénère le client Prisma (aussi lancé au `postinstall`) |
| `prisma:migrate`  | Crée et applique une migration, puis régénère le client (Prisma 7 ne le fait plus) |
| `prisma:studio`   | Explorateur de données dans le navigateur              |
| `openapi:export`  | Compile puis écrit la spécification dans `openapi.json` |
| `admin:create`    | Crée ou promeut un administrateur (voir `documentation/AUTHENTIFICATION.md`) |

## Configuration

Variables validées par [`src/config/env.schema.ts`](src/config/env.schema.ts) : si l'une est absente ou
invalide, l'API refuse de démarrer et liste les erreurs.

| Variable       | Obligatoire | Défaut        | Description                         |
|----------------|-------------|---------------|-------------------------------------|
| `NODE_ENV`     | non         | `development` | `development`, `test`, `production` |
| `PORT`         | non         | `3000`        | Port HTTP (`4000` dans `.env.example` : le site occupe le 3000) |
| `DATABASE_URL` | **oui**     | —             | URL `postgresql://…`                |
| `SWAGGER_ENABLED` | non      | `true` hors production, `false` en production | Expose `/api/docs` et `/api/docs-json` |
| `REDIS_URL`    | **oui**     | —             | URL `redis://…` (base 0 en développement, 1 pour les tests) |
| `OTP_SECRET`   | **oui**     | —             | Clé secrète des codes SMS, 32 caractères minimum |
| `SMS_PROVIDER` | non         | `console`     | Fournisseur SMS ; `console` affiche les codes dans les logs et est interdit en production |
| `EMAIL_PROVIDER` | non       | `console`     | Fournisseur d'e-mails ; `console` affiche les e-mails dans les logs et est interdit en production |
| `FRONTEND_URL` | non         | `http://localhost:3000` | Application web (redirections après la connexion Google) |
| `TRUST_PROXY`  | non         | `0`           | Intermédiaires de confiance devant l'API : `1` en production (Next.js relaie l'en-tête du serveur frontal sans y ajouter d'entrée) ; une valeur trop haute permet de falsifier l'IP |
| `STORAGE_PROVIDER` | non     | `s3`          | Stockage des fichiers privés ; `memory` réservé aux tests |
| `S3_ENDPOINT` | non        | —             | Service compatible S3 (RustFS local : `http://127.0.0.1:9000`) |
| `S3_REGION`   | non        | `us-east-1`   | Région S3 |
| `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | avec `s3` | — | Bucket privé et accès (voir `documentation/FICHIERS.md`) |
| `S3_FORCE_PATH_STYLE` | non | `true`         | Adressage par chemin (RustFS et la plupart des services S3) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | non | — | Connexion Google : les trois ou aucune |

Fichier chargé : `.env`, ou `.env.test` quand `NODE_ENV=test` (cas de Vitest).
Les variables déjà définies dans l'environnement sont prioritaires.

## Conventions

- **ESM** : les imports relatifs se terminent par `.js` (`import { X } from './x.js'`).
- Tests unitaires à côté du code (`*.spec.ts`), tests e2e dans `test/`. Mocks : `vi.fn()`.
- Les tests e2e passent par `configureApp()` pour vérifier les routes réelles (`/api/v1/…`).
- Le client Prisma est généré dans `src/generated/` (non versionné).
- Toute modification du schéma passe par une migration versionnée (`prisma:migrate`) ; modèle décrit dans [`documentation/MODELE_DONNEES.md`](../documentation/MODELE_DONNEES.md).
- Erreurs : un filtre global renvoie toujours le format `ErrorResponse` ; une erreur inattendue (500) ne divulgue aucun détail.
- Validation : schémas Zod passés à `@Body({ schema })` / `@Query({ schema })` ; les erreurs listent chaque champ invalide (400).
- Authentification : toutes les routes exigent une session, sauf celles marquées `@Public()` ; utilisateur courant via `@CurrentUser()`. Voir [`documentation/AUTHENTIFICATION.md`](../documentation/AUTHENTIFICATION.md).
- `GET /api/v1/health` est public : il ne renvoie que des statuts, jamais de détail d'erreur.
- Toute route est documentée dans Swagger (`@ApiTags`, `@ApiOperation`, toutes les réponses) ; `test/openapi.e2e-spec.ts` le vérifie.
