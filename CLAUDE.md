# CLAUDE.md — Contexte du projet pour Claude Code

## Le projet
Plateforme web de location de véhicules type Airbnb / Turo, marché initial **Bénin**, extension prévue vers d'autres pays africains.
Elle met en relation propriétaires (particuliers et agences) et locataires. La plateforme gère annonces, réservations, paiements, commissions, contrats, états des lieux, avis, litiges et administration.

**Avantage concurrentiel : la confiance.** Identités vérifiées (KYC), véhicules contrôlés (carte grise, assurance, visite technique), paiement sécurisé avec fonds bloqués puis reversés, caution, contrat numérique, état des lieux photo horodaté, avis croisés après location réelle, journal d'audit.

Spécificités retenues : location avec ou sans chauffeur, comptes Agence (plusieurs véhicules et gestionnaires), mobile-first et économe en données (PWA plus tard), multi-pays dès la base (devise XOF d'abord, français d'abord, villes paramétrables).

## Rôle de Claude
Chef de projet technique, architecte, UI/UX, dev frontend/backend, DevOps et QA.
L'utilisateur est sous **Windows**, apprend en construisant, et veut une application professionnelle, pas un prototype.

Règles de travail :
- Avancer **une tâche à la fois**, expliquer brièvement chaque décision technique.
- Ne jamais supposer qu'une commande a réussi : vérifier le résultat.
- En cas d'erreur, l'analyser avant de corriger.
- Pas de solution provisoire qui compliquerait la suite.
- Ne pas passer à la phase suivante tant que les critères de validation ne sont pas remplis.
- Chaque tâche précise : objectif, fichiers, commandes, code, tests, critères de validation, commit, cases à cocher.
- Demander confirmation à l'utilisateur avant les actions irréversibles, les push vers `main` et toute fusion dans `main`.

## Stack technique (décidée)
- **TypeScript** partout, **pnpm workspaces** (monorepo).
- Frontend : **Next.js (React) + Tailwind CSS**.
- Backend : **NestJS**, API REST versionnée `/api/v1`. **Monolithe modulaire** (pas de microservices).
- Base : **PostgreSQL + Prisma** (migrations versionnées).
- **Redis + BullMQ** (cache, files : notifications, SMS, expiration de réservations, versements).
- Stockage compatible **S3** (RustFS en local ; MinIO abandonné : plus d'images Docker publiées depuis fin 2025).
- Paiement : agrégateur béninois (**FedaPay** ou **KKiaPay**, choix en phase Paiements), Mobile Money MTN / Moov / Celtiis + carte.
- Tests : Vitest/Jest, Testing Library, Playwright.
- DevOps : Docker, docker-compose, GitHub Actions.
- Design : Figma.

Modules backend prévus : auth, users, verification, vehicles, availability, search, bookings, payments, payouts, contracts, inspections, reviews, notifications, disputes, admin, audit.
Sécurité dès la conception : validation de toutes les entrées, rôles (locataire, propriétaire, agence, admin), argon2, audit des actions sensibles, données personnelles protégées, secrets jamais versionnés (`.env` ignoré, seul `.env.example` est commité).

## Structure du dépôt
`designer/`, `frontend/`, `backend/`, `devops/` (docker, ci-cd, deployment), `documentation/`, `project-management/`, plus `.github/workflows/` (CI).
Dans `frontend/` et `backend/`, la structure interne (`src/…`) est générée par Next.js et NestJS selon leurs conventions. Les `.gitkeep` sont supprimés dès qu'un dossier contient de vrais fichiers.
Fins de ligne **LF** imposées (`.gitattributes`, `.editorconfig`, `core.autocrlf false`).

## Git
- `main` : stable, protégée, jamais de travail direct dessus.
- `develop` : branche par défaut sur GitHub (dépôt privé `vehicle-marketplace`).
- `feature/design-*`, `feature/frontend-*`, `feature/backend-*`, `feature/devops-*`, `fix/*` : partent de `develop` et y reviennent par Pull Request.
- Les mises à jour des fichiers de suivi (`project-management/`) se font directement sur `develop`.
- Commits au format Conventional Commits : `feat(scope): …`, `fix`, `docs`, `chore`, `test`, `ci`.

## Suivi
`project-management/MASTER_CHECKLIST.md` et `ROADMAP.md` sont la source de vérité sur l'avancement. À chaque fin de tâche : cocher les cases, ajouter le commit au journal, noter les blocages.

## Planning de la phase 0
| Tâche | Département | Livrable | Statut |
|---|---|---|---|
| 0.1 | Gestion | Structure de dossiers, Git initialisé | ✅ |
| 0.2 | Gestion | README, .gitignore, .gitattributes, .editorconfig, ROADMAP, checklist, branche develop | ✅ |
| 0.2b | Gestion | Dépôt GitHub privé, main + develop poussées, develop par défaut | ✅ |
| 0.3 | DevOps | docker-compose (PostgreSQL, Redis, RustFS) + `.env.example`, sur `feature/devops-docker-compose` | ✅ |
| 0.4 | Backend | NestJS + Prisma + config validée + `GET /api/v1/health` testé | ⏭️ prochaine |
| 0.5 | Frontend | Next.js + Tailwind + ESLint/Prettier + Vitest | |
| 0.6 | Designer | Identité visuelle, espace Figma, design system initial, personas | |
| 0.7 | DevOps | CI GitHub Actions (lint + tests), protection de `main` | |
| 0.8 | Clôture | Checklist complète, fusion develop → main, tag v0.0.1 | |
