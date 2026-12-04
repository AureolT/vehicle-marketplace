# Dohoun

Plateforme de location de véhicules entre particuliers et agences, inspirée du modèle Airbnb / Turo.
Marché cible initial : **Bénin**, avec une architecture prévue pour l'expansion vers d'autres pays africains.

> Identité visuelle, personas et parcours : [`designer/README.md`](designer/README.md).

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
| Stockage      | Compatible S3 (RustFS en local)              |
| Tests         | Vitest / Jest, Testing Library, Playwright   |
| DevOps        | Docker, docker-compose, GitHub Actions       |
| Design        | Figma                                        |

## Structure du dépôt

```text
vehicle-marketplace/
├── designer/            Identité visuelle, design system, wireframes, maquettes
├── frontend/            Application web Next.js
├── backend/             API NestJS
├── e2e/                 Tests de bout en bout dans un navigateur (Playwright)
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

### Infrastructure locale (PostgreSQL, Redis, stockage S3)

```bash
cp devops/docker/.env.example devops/docker/.env   # puis changer les mots de passe
docker compose -f devops/docker/docker-compose.yml up -d
```

Détails et commandes utiles : [`devops/docker/README.md`](devops/docker/README.md).

Pile de production (images Docker, Caddy, PostgreSQL, Redis) et son essai sur un poste :
[`devops/deployment/README.md`](devops/deployment/README.md).

### Backend (API NestJS)

```bash
pnpm install
cp backend/.env.example backend/.env
cp backend/.env.test.example backend/.env.test
pnpm dev:backend          # API sur http://localhost:4000/api/v1/health
```

Détails : [`backend/README.md`](backend/README.md). Documentation de l'API : http://localhost:4000/api/docs.

### Frontend (Next.js)

```bash
cp frontend/.env.example frontend/.env.local
pnpm dev:frontend         # site sur http://localhost:3000 (relaie /api vers l'API)
```

Détails : [`frontend/README.md`](frontend/README.md).

### Commandes globales (racine)

| Commande            | Rôle                                         |
|---------------------|----------------------------------------------|
| `pnpm infra:up`     | Démarre PostgreSQL, Redis et RustFS          |
| `pnpm infra:stop`   | Arrête l'infrastructure (données conservées) |
| `pnpm dev:backend`  | API en mode développement                    |
| `pnpm dev:frontend` | Application web en mode développement        |
| `pnpm lint`         | Lint de tous les paquets                     |
| `pnpm typecheck`    | Vérification des types de tous les paquets   |
| `pnpm format:check` | Vérification du formatage                    |
| `pnpm test`         | Tests unitaires de tous les paquets          |
| `pnpm test:e2e`     | Tests e2e (backend, base de test)            |
| `pnpm test:browser` | Parcours complets dans Chromium (site + API, base de test) |
| `pnpm build`        | Build de tous les paquets                    |

### Tests dans un navigateur

`pnpm test:browser` compile l'API et une version du site réservée aux tests (`frontend/.next-e2e`),
les démarre sur les ports **4100** et **3100** (le site de développement sur 3000 et 4000 n'est pas touché),
vide la base de test de `backend/.env.test` (nom finissant par `_test`) et sa base Redis
(1 ou 3), puis rejoue les parcours dans Chromium.
Les SMS et e-mails sont écrits dans `e2e/.outbox/` (fournisseurs `outbox`, acceptés seulement avec
`NODE_ENV=test`). Prérequis : Docker démarré, `backend/.env.test` présent, et une fois
`pnpm --filter e2e exec playwright install chromium`.

Parcours rejoués : inscription et connexion, agence et invitation d'un gérant, vérification d'une pièce
d'identité (refus motivé puis validation), annonce d'un propriétaire jusqu'à sa publication (photos,
documents, examen), réservation (inscription du locataire depuis la fiche, vérifications, demande,
acceptation, annulation par le propriétaire, retrait d'une demande), paiement (compte de versement avec
code SMS, Mobile Money et carte, annulation tardive avec remboursement et versement au loueur, choix du
réseau pour un remboursement), contrat et états des lieux (projet de contrat avant d'accepter, contrat figé
au paiement et son PDF, état des lieux de départ pris au téléphone avec une différence signalée puis une
signature par code SMS, retour avec une retenue sur la caution acceptée par le locataire), avis (un commentaire avec des
coordonnées refusé, publication des deux avis ensemble, note sur la fiche et profil public du loueur,
signalement, lien de désinscription d'un e-mail, choix des e-mails), litige et administration (litige
ouvert avec une photo, réponse du loueur, décision de l'opératrice depuis le tableau de bord, journal
d'audit, fiche d'un compte, suspension d'une annonce, avis masqué par la modération) et contrôles de sécurité. Chaque personne simulée utilise sa propre adresse de connexion
(`e2e/support/fixtures.ts`) : les limites par connexion restent actives sans être épuisées par la série.

`pnpm test:e2e` et `pnpm test:browser` vident tous deux la base de test : n'en lancez jamais deux en même
temps (par exemple depuis deux copies du dépôt).

## Stratégie Git

- `main` : version stable, mise à jour uniquement par Pull Request fusionnée sur GitHub
- `develop` : intégration du développement
- `feature/design-*`, `feature/frontend-*`, `feature/backend-*`, `feature/devops-*` : fonctionnalités
- `fix/*` : corrections

Messages de commit au format [Conventional Commits](https://www.conventionalcommits.org/fr/).

Chaque Pull Request passe par la CI (lint, types, tests, build, e2e) : voir [`devops/ci-cd/README.md`](devops/ci-cd/README.md).

**Garde-fou local** : GitHub Free ne permet pas de protéger les branches d'un dépôt privé. Le hook
[`.githooks/pre-push`](.githooks/pre-push), activé automatiquement par `pnpm install`, refuse tout push
vers `main` et toute réécriture ou suppression de `develop`. Dérogation exceptionnelle, après accord :
`ALLOW_PROTECTED_PUSH=1 git push …`. Activation manuelle si besoin : `pnpm run prepare`.

## Suivi du projet

Voir [`project-management/ROADMAP.md`](project-management/ROADMAP.md)
et [`project-management/MASTER_CHECKLIST.md`](project-management/MASTER_CHECKLIST.md).

## Statut

Phases 0 à 9 terminées : comptes et agences, vérification d'identité, annonces de véhicules,
calendrier et recherche publique, réservations (demande, réponse, annulation, expiration, chauffeurs
d'agence), paiements avec FeexPay (Mobile Money et carte, remboursements, versements aux loueurs), contrats figés au
paiement et états des lieux de départ et de retour (photos, signature dans l'application ou par code SMS,
retenue sur la caution, acceptation tacite et clôture automatique), avis croisés publiés à l'aveugle (notes
sur les annonces, profils publics, signalements), rappels de la réservation et e-mails mis en forme avec le
choix des e-mails « rappels » et « avis », litiges tranchés par l'opératrice (caution partagée, remboursement
sur le prix) et espace d'administration (tableau de bord, avis signalés, virements et paiements à traiter,
comptes, annonces, villes, réglages et journal d'audit). En local, `PAYMENT_PROVIDER=development`
simule FeexPay : un numéro qui finit par `00` est accepté, et la carte passe par une page de test. Prochaine
étape : pré-production (phase 10). Détail dans la
[`ROADMAP`](project-management/ROADMAP.md).
