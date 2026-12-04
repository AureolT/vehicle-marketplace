# Déploiement (production et recette)

Pile Docker Compose décrite dans [`documentation/MISE_EN_PRODUCTION.md`](../../documentation/MISE_EN_PRODUCTION.md) :
un serveur, le site, l'API et ses tâches planifiées, PostgreSQL, Redis et les sauvegardes, une copie de la
pile par environnement (production, recette), et devant elles un serveur frontal Caddy commun (`edge/`). Les
fichiers sont dans le stockage objet S3 de l'hébergeur. Préparation du serveur, livraison, retour arrière,
secrets et incidents : [`EXPLOITATION.md`](../../documentation/EXPLOITATION.md). Surveillance :
[`SURVEILLANCE.md`](../../documentation/SURVEILLANCE.md) ; sauvegardes :
[`SAUVEGARDES.md`](../../documentation/SAUVEGARDES.md) ; tests de charge sur la recette :
[`devops/load-tests`](../load-tests/README.md).

```mermaid
flowchart LR
    I((Internet)) -- "80, 443" --> C[edge : caddy]
    subgraph edge [dohoun-edge, commun aux piles]
        C --> S[site :3000]
    end
    subgraph app
        S -- "/api" --> A[api :4000]
    end
    subgraph data [data, sans accès extérieur]
        M[migrate] --> P[(postgres)]
        A --> P
        A --> R[(redis)]
        K[backup] --> P
    end
    A -- HTTPS --> X[S3, FeexPay,<br/>e-mails, SMS, Sentry]
    K -- "egress, chiffré" --> Y[(Second stockage)]
```

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `compose.yml` | Pile d'un environnement : `site`, `api`, `migrate`, `postgres`, `redis`, `backup` ; le site rejoint le réseau `dohoun-edge` sous le nom `<projet>-site` |
| `edge/compose.yml`, `edge/Caddyfile`, `edge/.env.example` | Serveur frontal : seul à publier 80 et 443 ; HTTPS automatique (Let's Encrypt), `www` redirigé, recette protégée par mot de passe, limites de débit par visiteur et par site, compression, journaux JSON |
| `caddy/Dockerfile` | Caddy avec le module `caddy-ratelimit` (absent de l'image officielle) |
| `server/dohoun-deploy` | Script de déploiement du serveur, appelé par la CI en SSH : version, sauvegarde avant la production, démarrage vérifié, retour arrière |
| `.env.example` | Variables de la pile : nom de la pile, domaine, version déployée, origine du stockage (`FILES_ORIGIN`), indexation par les moteurs de recherche (`ALLOW_INDEXING`), suivi des erreurs du site (`SITE_SENTRY_DSN`, `SENTRY_ENVIRONMENT`), mots de passe de PostgreSQL et Redis |
| `api.env.example` | Configuration de l'API en production : secrets, fournisseurs, stockage, FeexPay, Sentry |
| `backup.env.example` | Sauvegardes : second stockage, mots de passe de chiffrement, bucket des fichiers, signaux de surveillance |
| `backup/` | Image des sauvegardes : restic, rclone, client PostgreSQL, calendrier et scripts |
| `compose.local.yml`, `local.env.example`, `api.local.env.example`, `backup.local.env.example`, `edge/compose.local.yml`, `edge/local.env.example` | La même pile et le serveur frontal lancés sur un poste, pour les essayer |

Les images sont construites depuis la racine du dépôt :

| Image | Dockerfile | Contenu |
| --- | --- | --- |
| `api` | `backend/Dockerfile` (cible `runtime`) | API compilée et dépendances de production ; utilisateur `node` ; contrôle de santé sur `/api/v1/health` |
| `migrate` | `backend/Dockerfile` (cible `migrate`) | `prisma migrate deploy`, lancé à chaque démarrage de la pile avant l'API |
| `site` | `frontend/Dockerfile` | Next.js en mode autonome (`NEXT_OUTPUT=standalone`) ; `/maquettes` et `/design-system` renvoient 404 ; politique de contenu posée par `src/proxy.ts` |
| `caddy` | `devops/deployment/caddy/Dockerfile` (contexte `devops/deployment/caddy`) | Caddy 2.11 et `caddy-ratelimit` |
| `backup` | `devops/deployment/backup/Dockerfile` (contexte `devops/deployment/backup`) | Alpine 3.23, client PostgreSQL 17, restic, rclone, supercronic ; utilisateur `backup` |

Les images `api`, `migrate` et `site` partent de `node:26-trixie-slim` mis à jour ; les images `api` et `site`
n'embarquent ni npm ni corepack, inutiles à l'exécution. Analyse avant chaque version, sans accès au démon
Docker : `docker save` de l'image puis `trivy image --input` (vulnérabilités hautes et critiques corrigées).

## Essayer la pile sur un poste

Docker démarré, ports 8080 et 8443 libres. Depuis `devops/deployment`, le réseau partagé, la pile, puis
le serveur frontal :

```bash
docker network create dohoun-edge
docker compose -f compose.yml -f compose.local.yml --env-file local.env.example up -d --build --wait
docker compose -f edge/compose.yml -f edge/compose.local.yml --env-file edge/local.env.example up -d --build --wait
```

Le site répond sur https://localhost:8443 (certificat local de Caddy, à accepter dans le navigateur) ;
https://recette.localhost:8443 demande le mot de passe de la recette (`equipe`, `recette-locale`), puis
répond 502 : aucune recette n'est lancée sur le poste. L'API
tourne en `NODE_ENV=development` avec les fournisseurs de développement : les codes envoyés par e-mail ou
SMS s'affichent dans ses journaux, les paiements sont simulés. Les photos ne s'affichent pas : les liens
signés visent `rustfs:9000`, que seule l'API joint.

```bash
docker compose -f compose.yml -f compose.local.yml --env-file local.env.example logs -f api
docker compose -f compose.yml -f compose.local.yml --env-file local.env.example down -v   # tout effacer
docker compose -f edge/compose.yml -f edge/compose.local.yml --env-file edge/local.env.example down -v
docker network rm dohoun-edge
```

La CI construit les cinq images, lance cette pile et le serveur frontal, puis sauvegarde la base et les fichiers et vérifie la
restauration, à chaque Pull Request (job « Images Docker et pile de production »).

```bash
docker compose -f compose.yml -f compose.local.yml --env-file local.env.example run --rm backup backup-database
docker compose -f compose.yml -f compose.local.yml --env-file local.env.example run --rm backup restore-check
```

## Sur le serveur

Préparation, dossiers (`/srv/dohoun/edge`, `/srv/dohoun/production`, `/srv/dohoun/recette`), réglages
GitHub et livraison : [`EXPLOITATION.md`](../../documentation/EXPLOITATION.md). La CI publie les images dans
`ghcr.io` et appelle `dohoun-deploy` en SSH (workflow « Livraison », `.github/workflows/deploy.yml`) : la
recette à chaque fusion sur `develop`, la production et le serveur frontal à chaque tag `vX.Y.Z` sur `main`.

L'ordre de démarrage est garanti : PostgreSQL et Redis sains → migrations réussies → API saine → site sain.
Une version qui ne démarre pas (migration en échec, contrôle de santé rouge) est remplacée par la précédente
par `dohoun-deploy` ; les migrations déjà appliquées restent.

### Commandes utiles

Dans le dossier de la pile, en `deploy` :

```bash
dohoun-deploy status                                   # versions en place
docker compose ps -a                                   # état des services
docker compose logs -f api                             # journaux de l'API
docker compose exec api node dist/cli/create-admin.js \
  --phone "01 97 00 00 00" --email operatrice@exemple.bj --first-name Prénom --last-name Nom
docker compose exec postgres psql -U dohoun -d dohoun  # console SQL
```

## Points d'attention

- **Ports** : seuls 80 et 443 (TCP et UDP pour HTTP/3) sont publiés, par le serveur frontal. PostgreSQL et Redis sont sur le réseau
  `data`, interne : ils ne joignent pas Internet et ne sont pas joignables depuis l'extérieur.
- **Adresse du visiteur** : Caddy remplace l'en-tête `X-Forwarded-For` reçu ; le site le transmet à l'API,
  réglée avec `TRUST_PROXY=1`. L'API journalise donc l'adresse vue par Caddy (vérifié sur la pile locale).
- **Secrets** : `.env`, `api.env` et `backup.env` restent sur le serveur (ignorés par Git, `chmod 600`, compte `deploy`),
  jamais dans les images. Les mots de passe de chiffrement des sauvegardes sont aussi gardés hors du
  serveur.
- **Réseau `egress`** : seul le service `backup` y est, à côté de `data`, pour joindre le second stockage.
  PostgreSQL et Redis restent sans accès extérieur.
- **Image `migrate`** : environ 1,4 Go, car elle reprend les dépendances de développement pour le CLI
  Prisma. À alléger si le temps de téléchargement gêne.
- **Limites de débit** : par adresse vue par Caddy (`{remote_host}`), décrites dans
  [`SECURITE.md`](../../documentation/SECURITE.md#limites-de-débit-au-serveur-frontal). Sur le serveur, vérifier
  que Docker transmet la vraie adresse des visiteurs (en IPv6, le relais de ports de Docker peut la remplacer
  par celle de la passerelle : activer IPv6 sur le réseau `dohoun-edge` ou désactiver `userland-proxy`). Sinon tous
  les visiteurs partagent une seule limite.
- **Politique de contenu** : `FILES_ORIGIN` (dans `.env`) doit être l'origine des liens signés du stockage,
  sinon les photos ne s'affichent pas. Elle est lue au démarrage du site : redémarrer `site` après un
  changement.
- **Redis** : le mot de passe passe par la ligne de commande du conteneur (`--requirepass`), visible par
  `docker inspect` ; seul root y accède sur le serveur.
- **Utilisateurs** : `api` et `site` tournent en `node`, `backup` en `backup` ; Caddy en root dans son
  conteneur, pour ouvrir les ports 80 et 443.
