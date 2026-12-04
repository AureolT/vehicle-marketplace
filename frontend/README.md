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
# depuis la racine du dépôt, API démarrée (pnpm dev:backend, port 4000)
pnpm install
cp frontend/.env.example frontend/.env.local
pnpm dev:frontend        # http://localhost:3000
```

## Accès à l'API

Le navigateur ne parle qu'au site : Next.js relaie `/api/*` vers l'API (`API_URL`, port 4000 en local).
Une seule origine, donc le cookie de session reste `HttpOnly` et la connexion Google fonctionne sans
configuration supplémentaire.

- Client typé : `src/lib/api/client.ts` (`openapi-fetch`) et `call()`, qui distingue succès, erreur
  de l'API et coupure réseau.
- Types générés depuis la spécification Swagger : `src/lib/api/schema.ts` (ne pas modifier à la main).
  Après une modification de l'API : `pnpm api:types` à la racine, puis commiter le fichier. La CI échoue
  si les types ne correspondent plus à l'API.
- Erreurs : `toFormErrors()` place chaque message de validation sous son champ.

| Variable  | Défaut                  | Rôle                                        |
| --------- | ----------------------- | ------------------------------------------- |
| `API_URL` | `http://localhost:4000` | Adresse de l'API vue par le serveur Next.js |

En production, un serveur frontal (nginx ou Caddy) placé devant le site transmet l'adresse IP des
visiteurs ; l'API la lit avec `TRUST_PROXY=1` (voir `backend/README.md`).

## Pages

| Adresse                                                         | Contenu                                                                                                  |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `/connexion`                                                    | Connexion (e-mail ou numéro + mot de passe, ou Google)                                                   |
| `/inscription`                                                  | Inscription (nom, e-mail, mot de passe ; code d’invitation pendant la bêta), puis code reçu par e-mail   |
| `/inscription/google`                                           | Prénom et nom, si Google ne les fournit pas                                                              |
| `/mot-de-passe-oublie`                                          | Réinitialisation par code reçu par e-mail ou par SMS                                                     |
| `/compte`                                                       | Espace personnel (connexion exigée), vérification du numéro par SMS                                      |
| `/compte/bienvenue`                                             | « Que souhaitez-vous faire ? » après une inscription directe                                             |
| `/compte/profil`                                                | Nom, e-mail (changement par code), téléphone (ajout et vérification), mot de passe, devenir propriétaire |
| `/compte/agences`                                               | Choix de l’agence (membres de plusieurs agences), invitations reçues                                     |
| `/compte/agences/[id]`                                          | Fiche agence : informations, membres, invitations et transfert (titulaire)                               |
| `/compte/agences/nouvelle`                                      | Création d’une agence (« Gérerez-vous vous-même l’agence ? »)                                            |
| `/compte/reservations`                                          | Réservations du locataire, détail et annulation (`documentation/RESERVATIONS.md`)                        |
| `/compte/demandes`                                              | Demandes reçues par un propriétaire ou une agence : réponse, chauffeur, annulation                       |
| `/compte/missions`                                              | Missions d’un chauffeur d’agence                                                                         |
| `/compte/profil/donnees`                                        | « Mes données » : copie des données et suppression du compte (`documentation/DONNEES_PERSONNELLES.md`)   |
| `/aide`, `/conditions`, `/confidentialite`, `/mentions-legales` | Aide et pages légales (textes de travail), liées en pied de page                                         |

Le menu de l’espace compte suit les rôles : un locataire seul ne voit que _Mon compte_, _Mes réservations_ et _Profil_ ;
un propriétaire ou un gérant voit aussi _Demandes reçues_, un chauffeur _Mes missions_ ;
un membre d’agence voit aussi l’onglet de son agence (ou _Mes agences_ s’il en a plusieurs). Les droits
restent vérifiés par l’API.

## Scripts (`pnpm --filter frontend <script>` ou depuis `frontend/`)

| Script                    | Rôle                                                         |
| ------------------------- | ------------------------------------------------------------ |
| `dev`                     | Serveur de développement                                     |
| `build` / `start`         | Build de production puis exécution                           |
| `lint`                    | ESLint                                                       |
| `typecheck`               | Génère les types des routes (`next typegen`) puis `tsc`      |
| `format` / `format:check` | Prettier (écriture / vérification)                           |
| `test` / `test:watch`     | Tests Vitest (`src/**/*.test.tsx`)                           |
| `api:types`               | Régénère les types de l'API depuis `../backend/openapi.json` |

## Conventions

- Routes dans `src/app/` (App Router) ; textes de l'interface en français.
- Mobile-first : styles de base pour mobile, variantes `sm:` / `md:` pour les écrans plus larges.
- Design system : jetons dans `src/app/globals.css` (classes `bg-brand`, `text-secondary`, `text-h1`…), composants dans `src/components/` ; la palette Tailwind par défaut est désactivée. Aperçu : `/design-system` (développement uniquement). Règles : [`designer/design-system/IDENTITE.md`](../designer/design-system/IDENTITE.md).
- Sobriété en données : polices système (aucune police téléchargée), pages statiques quand c'est possible.
  Référence actuelle de la page d'accueil : HTML 2,5 Ko et JS 174 Ko (gzip).
- Tests à côté des composants (`*.test.tsx`), requêtes par rôle accessible (`getByRole`).

## Télémétrie

Next.js envoie par défaut des statistiques d'usage anonymes. Elles sont désactivées pour ce projet :
en local avec `pnpm --filter frontend exec next telemetry disable`, en CI avec `NEXT_TELEMETRY_DISABLED=1`.
