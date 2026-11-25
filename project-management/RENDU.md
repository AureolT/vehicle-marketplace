# RENDU — État de ce qui est livré

Dernière mise à jour : 2026-11-25 (fin de la tâche 0.5)

Vue d'ensemble de ce qui fonctionne aujourd'hui. Le détail tâche par tâche est dans
[`MASTER_CHECKLIST.md`](MASTER_CHECKLIST.md), le planning dans [`ROADMAP.md`](ROADMAP.md).

> **Où en est-on ?** Le socle technique est en place (infrastructure, API, application web).
> Aucune fonctionnalité métier n'est encore développée : comptes, véhicules et réservations
> commencent en phase 1. Le back-office d'administration est prévu en phase 9.

## Infrastructure — tâche 0.3

- Docker lance **PostgreSQL 17** (base de développement + base de test), **Redis 7.4** et
  **RustFS** (stockage de fichiers compatible S3, à la place de MinIO qui ne publie plus d'images).
- Services accessibles uniquement depuis le poste local, protégés par mot de passe,
  données conservées dans des volumes Docker.
- Démarrage : `pnpm infra:up` — détails dans [`devops/docker/README.md`](../devops/docker/README.md).

## Backend / API — tâche 0.4 + documentation Swagger

- API **NestJS 12** servie sous `/api/v1`, connectée à PostgreSQL via **Prisma 7**
  (aucune table pour l'instant).
- Configuration validée au démarrage : l'API refuse de démarrer si une variable est absente ou invalide.
- Route disponible : `GET /api/v1/health` (vérifie la base de données ; aucun détail technique exposé).
- Documentation **Swagger** sur `/api/docs` (désactivée par défaut en production) ;
  un test échoue si une route n'y est pas documentée.
- Conventions de l'API (versions, erreurs, pagination, montants) :
  [`documentation/API_DOCUMENTATION.md`](../documentation/API_DOCUMENTATION.md).
- Tests : 10 unitaires et 10 e2e, tous réussis.
- Détails : [`backend/README.md`](../backend/README.md).

## Frontend — tâche 0.5

- Application **Next.js 16** + **Tailwind CSS 4**, en français, mobile-first.
- Pages : accueil temporaire (présentation des engagements de confiance) et page 404.
- Sobriété en données : polices système, pages statiques. Poids de l'accueil (gzip) :
  HTML 2,5 Ko, CSS 2 Ko, JS 174 Ko.
- Tests : 3 tests de composants, tous réussis.
- Démarrage : `pnpm dev:frontend` — détails dans [`frontend/README.md`](../frontend/README.md).

## Qualité et règles du dépôt

- Contrôles disponibles à la racine pour tout le monorepo : `pnpm lint`, `pnpm typecheck`,
  `pnpm format:check`, `pnpm test`, `pnpm test:e2e`, `pnpm build`.
- Commits courts au format Conventional Commits, passage par Pull Request vers `develop`.
- Secrets jamais versionnés (seuls les fichiers `.env.example` le sont).
- Télémétries tierces désactivées (NestJS Observe, Next.js, Scarf).

## Reste à faire pour clôturer la phase 0

| Tâche | Contenu                                                            | Statut      |
|-------|--------------------------------------------------------------------|-------------|
| 0.6   | Identité visuelle, espace Figma, design system initial, personas  | ⏭️ prochaine |
| 0.7   | Intégration continue GitHub Actions, protection de la branche `main` | à venir     |
| 0.8   | Clôture : fusion `develop` → `main`, version v0.0.1                | à venir     |
