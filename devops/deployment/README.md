# Déploiement (production et recette)

Pile Docker Compose décrite dans [`documentation/MISE_EN_PRODUCTION.md`](../../documentation/MISE_EN_PRODUCTION.md) :
un serveur, Caddy devant le site, l'API et ses tâches planifiées, PostgreSQL, Redis et les sauvegardes. Les
fichiers sont dans le stockage objet S3 de l'hébergeur. Surveillance :
[`SURVEILLANCE.md`](../../documentation/SURVEILLANCE.md) ; sauvegardes :
[`SAUVEGARDES.md`](../../documentation/SAUVEGARDES.md) ; tests de charge sur la recette :
[`devops/load-tests`](../load-tests/README.md).

```mermaid
flowchart LR
    I((Internet)) -- "80, 443" --> C[caddy]
    subgraph web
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
| `compose.yml` | Pile de production : `caddy`, `site`, `api`, `migrate`, `postgres`, `redis`, `backup` |
| `Caddyfile` | HTTPS automatique (Let's Encrypt), `www` redirigé vers le domaine, limites de débit par visiteur, compression, journaux JSON |
| `caddy/Dockerfile` | Caddy avec le module `caddy-ratelimit` (absent de l'image officielle) |
| `.env.example` | Variables de la pile : domaine, version déployée, origine du stockage (`FILES_ORIGIN`), indexation par les moteurs de recherche (`ALLOW_INDEXING`), suivi des erreurs du site (`SITE_SENTRY_DSN`, `SENTRY_ENVIRONMENT`), mots de passe de PostgreSQL et Redis |
| `api.env.example` | Configuration de l'API en production : secrets, fournisseurs, stockage, FeexPay, Sentry |
| `backup.env.example` | Sauvegardes : second stockage, mots de passe de chiffrement, bucket des fichiers, signaux de surveillance |
| `backup/` | Image des sauvegardes : restic, rclone, client PostgreSQL, calendrier et scripts |
| `compose.local.yml`, `local.env.example`, `api.local.env.example`, `backup.local.env.example` | La même pile lancée sur un poste, pour l'essayer |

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

Docker démarré, ports 8080 et 8443 libres. Depuis `devops/deployment` :

```bash
docker compose -f compose.yml -f compose.local.yml --env-file local.env.example up -d --build --wait
```

Le site répond sur https://localhost:8443 (certificat local de Caddy, à accepter dans le navigateur). L'API
tourne en `NODE_ENV=development` avec les fournisseurs de développement : les codes envoyés par e-mail ou
SMS s'affichent dans ses journaux, les paiements sont simulés. Les photos ne s'affichent pas : les liens
signés visent `rustfs:9000`, que seule l'API joint.

```bash
docker compose -f compose.yml -f compose.local.yml --env-file local.env.example logs -f api
docker compose -f compose.yml -f compose.local.yml --env-file local.env.example down -v   # tout effacer
```

La CI construit les cinq images, lance cette pile, puis sauvegarde la base et les fichiers et vérifie la
restauration, à chaque Pull Request (job « Images Docker et pile de production »).

```bash
docker compose -f compose.yml -f compose.local.yml --env-file local.env.example run --rm backup backup-database
docker compose -f compose.yml -f compose.local.yml --env-file local.env.example run --rm backup restore-check
```

## Sur le serveur

La préparation du serveur, la publication des images par la CI et le déploiement continu sont décrits à la
tâche 10.9. En attendant, la pile se lance ainsi, depuis une copie de ce dossier :

```bash
cp .env.example .env && chmod 600 .env           # domaine, version, mots de passe
cp api.env.example api.env && chmod 600 api.env  # secrets de l'API
cp backup.env.example backup.env && chmod 600 backup.env  # sauvegardes (documentation/SAUVEGARDES.md)
docker compose up -d --wait
```

L'ordre de démarrage est garanti : PostgreSQL et Redis sains → migrations réussies → API saine → site sain
→ Caddy. Une migration en échec arrête le déploiement avant l'API ; l'ancienne version reste en place
seulement si ses conteneurs n'ont pas été remplacés (voir le retour arrière en 10.9).

### Commandes utiles

```bash
docker compose ps -a                                   # état des services
docker compose logs -f api                             # journaux de l'API
docker compose exec api node dist/cli/create-admin.js \
  --phone "01 97 00 00 00" --email operatrice@exemple.bj --first-name Prénom --last-name Nom
docker compose exec postgres psql -U dohoun -d dohoun  # console SQL
```

## Points d'attention

- **Ports** : seuls 80 et 443 (TCP et UDP pour HTTP/3) sont publiés. PostgreSQL et Redis sont sur le réseau
  `data`, interne : ils ne joignent pas Internet et ne sont pas joignables depuis l'extérieur.
- **Adresse du visiteur** : Caddy remplace l'en-tête `X-Forwarded-For` reçu ; le site le transmet à l'API,
  réglée avec `TRUST_PROXY=1`. L'API journalise donc l'adresse vue par Caddy (vérifié sur la pile locale).
- **Secrets** : `.env`, `api.env` et `backup.env` restent sur le serveur (ignorés par Git, `chmod 600`),
  jamais dans les images. Les mots de passe de chiffrement des sauvegardes sont aussi gardés hors du
  serveur.
- **Réseau `egress`** : seul le service `backup` y est, à côté de `data`, pour joindre le second stockage.
  PostgreSQL et Redis restent sans accès extérieur.
- **Image `migrate`** : environ 1,4 Go, car elle reprend les dépendances de développement pour le CLI
  Prisma. À alléger si le temps de téléchargement gêne.
- **Limites de débit** : par adresse vue par Caddy (`{remote_host}`), décrites dans
  [`SECURITE.md`](../../documentation/SECURITE.md#limites-de-débit-au-serveur-frontal). Sur le serveur, vérifier
  que Docker transmet la vraie adresse des visiteurs (en IPv6, le relais de ports de Docker peut la remplacer
  par celle de la passerelle : activer IPv6 sur le réseau `web` ou désactiver `userland-proxy`). Sinon tous
  les visiteurs partagent une seule limite.
- **Politique de contenu** : `FILES_ORIGIN` (dans `.env`) doit être l'origine des liens signés du stockage,
  sinon les photos ne s'affichent pas. Elle est lue au démarrage du site : redémarrer `site` après un
  changement.
- **Redis** : le mot de passe passe par la ligne de commande du conteneur (`--requirepass`), visible par
  `docker inspect` ; seul root y accède sur le serveur.
- **Utilisateurs** : `api` et `site` tournent en `node`, `backup` en `backup` ; Caddy en root dans son
  conteneur, pour ouvrir les ports 80 et 443.
