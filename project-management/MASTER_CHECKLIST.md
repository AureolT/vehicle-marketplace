# MASTER CHECKLIST

Dernière mise à jour : tâche 0.2b

## PHASE 0 — INITIALISATION

### Gestion de projet
- [x] 0.0 Vérifier l'environnement de développement (Git, Node, pnpm, Docker)
- [x] 0.1 Créer la structure de dossiers et initialiser Git
- [x] 0.2 Créer README, .gitignore, .gitattributes, .editorconfig, ROADMAP, MASTER_CHECKLIST
- [x] 0.2 Premier commit et création de la branche develop
- [x] 0.2b Créer le dépôt GitHub et pousser main + develop

### DevOps
- [ ] 0.3 docker-compose : PostgreSQL, Redis, MinIO
- [ ] 0.3 Fichiers .env.example
- [ ] 0.7 Pipeline GitHub Actions (lint + tests)
- [ ] 0.7 Protection de la branche main

### Backend
- [ ] 0.4 Initialiser NestJS + TypeScript
- [ ] 0.4 Configurer PostgreSQL + Prisma
- [ ] 0.4 Valider les variables d'environnement au démarrage
- [ ] 0.4 Endpoint GET /api/v1/health + tests

### Frontend
- [ ] 0.5 Initialiser Next.js + TypeScript
- [ ] 0.5 Configurer Tailwind CSS, ESLint, Prettier
- [ ] 0.5 Configurer le routage et une page d'accueil temporaire
- [ ] 0.5 Configurer les tests (Vitest + Testing Library)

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

## Blocages
Aucun.
