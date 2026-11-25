# MASTER CHECKLIST

Dernière mise à jour : tâche 0.5

## PHASE 0 — INITIALISATION

### Gestion de projet
- [x] 0.0 Vérifier l'environnement de développement (Git, Node, pnpm, Docker)
- [x] 0.1 Créer la structure de dossiers et initialiser Git
- [x] 0.2 Créer README, .gitignore, .gitattributes, .editorconfig, ROADMAP, MASTER_CHECKLIST
- [x] 0.2 Premier commit et création de la branche develop
- [x] 0.2b Créer le dépôt GitHub et pousser main + develop

### DevOps
- [x] 0.3 docker-compose : PostgreSQL, Redis, RustFS (remplace MinIO)
- [x] 0.3 Fichiers .env.example
- [ ] 0.7 Pipeline GitHub Actions (lint + tests)
- [ ] 0.7 Protection de la branche main

### Backend
- [x] 0.4 Initialiser NestJS + TypeScript
- [x] 0.4 Configurer PostgreSQL + Prisma
- [x] 0.4 Valider les variables d'environnement au démarrage
- [x] 0.4 Endpoint GET /api/v1/health + tests
- [x] 0.4b Documentation Swagger (OpenAPI 3) + test garde-fou des routes

### Frontend
- [x] 0.5 Initialiser Next.js + TypeScript
- [x] 0.5 Configurer Tailwind CSS, ESLint, Prettier
- [x] 0.5 Configurer le routage et une page d'accueil temporaire
- [x] 0.5 Configurer les tests (Vitest + Testing Library + happy-dom)

### Designer
- [ ] 0.6 Définir l'identité visuelle (nom, couleurs, typographies)
- [ ] 0.6 Configurer l'espace Figma
- [ ] 0.6 Créer le design system initial (couleurs, typographie, boutons, champs)
- [ ] 0.6 Définir les personas et les parcours principaux

### Clôture de la phase 0
- [ ] 0.8 Tous les critères de validation remplis
- [ ] 0.8 Fusion develop → main et tag v0.0.1

## Journal des commits
| Tâche | Branche | Message |
|-------|---------|---------|
| 0.2 | main | chore(repo): initialize project structure and base configuration |
| 0.2b | develop | docs(project): update master checklist after GitHub setup |
| 0.3 | feature/devops-docker-compose | feat(devops): add docker-compose for postgres, redis and rustfs |
| 0.3 | develop | Merge pull request #1 (feature/devops-docker-compose → develop) |
| 0.3 | develop | docs(project): update master checklist after task 0.3 |
| 0.4 | feature/backend-nestjs-setup | feat(backend): bootstrap NestJS API with Prisma, validated config and health check |
| 0.4 | feature/backend-nestjs-setup | chore(repo): stop tracking local assistant files |
| 0.4 | develop | Merge pull request #2 (feature/backend-nestjs-setup → develop) |
| 0.4 | develop | docs(project): update checklist after task 0.4 |
| 0.4b | feature/backend-swagger | refactor: remove redundant comments |
| 0.4b | feature/backend-swagger | feat(backend): add Swagger documentation with OpenAPI guard test |
| 0.4b | develop | Merge pull request #3 (feature/backend-swagger → develop) |
| 0.4b | develop | docs(project): update checklist after Swagger task |
| 0.5 | feature/frontend-nextjs-setup | test(backend): raise e2e hook timeout |
| 0.5 | feature/frontend-nextjs-setup | chore: add shared typecheck and format scripts |
| 0.5 | feature/frontend-nextjs-setup | feat(frontend): set up Next.js app with Tailwind, ESLint, Prettier and Vitest |
| 0.5 | develop | Merge pull request #4 (feature/frontend-nextjs-setup → develop) |

## Blocages
| Date | Tâche | Blocage | Résolution |
|------|-------|---------|------------|
| 2026-11-24 | 0.3 | Docker Desktop ne démarrait pas : virtualisation AMD-V désactivée dans le BIOS (WSL2 impossible) | Virtualisation activée dans le BIOS + `wsl --install --no-distribution` |
| 2026-11-24 | 0.3 | MinIO ne publie plus d'images Docker (Docker Hub 404, Quay.io 401) | Remplacé par RustFS 1.0.6 (décision validée) ; README mis à jour |
| 2026-11-24 | 0.3 | Bootstrap de buckets intégré à RustFS 1.0.6 cassé (Public Access Block non supporté) | Service `rustfs-init` séparé avec la CLI `rc` |
| 2026-11-24 | 0.4 | Historique Git réécrit (messages nettoyés, fichier local retiré) et force push de develop | Sauvegarde bundle créée avant ; main non modifiée |
| 2026-11-24 | 0.4b | API refusait de démarrer avec une variable d'environnement vide (`SWAGGER_ENABLED=`) | Variable vide traitée comme absente |
| 2026-11-24 | 0.5 | Workers Vitest dépassant leur délai de démarrage (jsdom + forks, poste lent) | happy-dom + pool `threads` |
| 2026-11-24 | 0.5 | Tests e2e backend : démarrage de l'app > 10 s sous charge | `hookTimeout` e2e porté à 60 s |
| 2026-11-24 | 0.5 | `next dev` générait un fichier non désiré à la racine du frontend | Désactivé dans `next.config.ts` et ignoré par Git |

Aucun blocage en cours.
