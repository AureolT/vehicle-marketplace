# Vehicle Marketplace

Plateforme de location de véhicules entre particuliers et agences, inspirée du modèle Airbnb / Turo.
Marché cible initial : **Bénin**, avec une architecture prévue pour l'expansion vers d'autres pays africains.

> Nom commercial provisoire — l'identité de marque sera définie en phase 0 (Designer).

## Mission

Mettre en relation propriétaires de véhicules et locataires dans un cadre de **confiance** :
identités vérifiées, véhicules contrôlés, paiements sécurisés (Mobile Money et carte),
contrats numériques, états des lieux photographiés et système d'avis.

## Stack technique

| Couche        | Technologie                                  |
|---------------|----------------------------------------------|
| Frontend      | Next.js (React), TypeScript, Tailwind CSS    |
| Backend       | NestJS, TypeScript                           |
| Base de données | PostgreSQL + Prisma                        |
| Cache / files | Redis + BullMQ                               |
| Stockage      | Compatible S3 (MinIO en local)               |
| Tests         | Vitest / Jest, Testing Library, Playwright   |
| DevOps        | Docker, docker-compose, GitHub Actions       |
| Design        | Figma                                        |

## Structure du dépôt

```text
vehicle-marketplace/
├── designer/            Identité visuelle, design system, wireframes, maquettes
├── frontend/            Application web Next.js
├── backend/             API NestJS
├── devops/              Docker, CI/CD, déploiement
├── documentation/       Documentation technique et fonctionnelle
└── project-management/  Roadmap, checklists et suivi
```

## Prérequis

- Git
- Node.js (version LTS)
- pnpm
- Docker Desktop

## Démarrage

Les instructions d'installation et de lancement seront ajoutées au fur et à mesure de la phase 0.

## Stratégie Git

- `main` : version stable (protégée)
- `develop` : intégration du développement
- `feature/design-*`, `feature/frontend-*`, `feature/backend-*`, `feature/devops-*` : fonctionnalités
- `fix/*` : corrections

Messages de commit au format [Conventional Commits](https://www.conventionalcommits.org/fr/).

## Suivi du projet

Voir [`project-management/ROADMAP.md`](project-management/ROADMAP.md)
et [`project-management/MASTER_CHECKLIST.md`](project-management/MASTER_CHECKLIST.md).

## Statut

🚧 Phase 0 — Initialisation en cours.
