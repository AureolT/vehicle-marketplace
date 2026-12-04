# Surveillance

Journaux, suivi des erreurs, surveillance externe et alertes (tâche 10.7). Cadre et décisions :
[`MISE_EN_PRODUCTION.md`](MISE_EN_PRODUCTION.md). Sauvegardes : [`SAUVEGARDES.md`](SAUVEGARDES.md).

```mermaid
flowchart LR
    subgraph Serveur
        A[api] -- "JSON" --> L[(journaux Docker)]
        S[site] --> L
        C[caddy] -- "JSON" --> L
        B[backup] -- "signal" --> W
        A -- "files en retard" --> E[e-mail à l'opératrice]
    end
    A -- "erreurs" --> Y[Sentry UE]
    S -- "erreurs du serveur" --> Y
    W[Service de surveillance] -- "chaque minute" --> C
    W -- "e-mail, SMS" --> T[Équipe]
    Y -- "e-mail" --> T
```

## Journaux

| Service | Format | Contenu |
| --- | --- | --- |
| API | Une ligne JSON par événement (`LOG_FORMAT=json`, par défaut en production) : `level`, `pid`, `timestamp`, `context`, `message` | Démarrage, travaux planifiés, erreurs, et une ligne par requête (contexte `HTTP`) |
| Caddy | JSON (`edge/Caddyfile`) | Requêtes reçues, refus des limites de débit |
| Sauvegardes | JSON (`level`, `time`, `job`, `message`) | Début, fin et durée de chaque travail, échecs |

Une requête de l'API est journalisée avec sa **méthode**, son **chemin sans paramètres** (`?…` retiré), son
**statut** et sa **durée** en millisecondes : `warn` pour un 4xx, `error` pour un 5xx. Ni adresse IP, ni
en-têtes, ni corps, ni compte. Les contrôles de santé réussis (`/api/v1/health`) ne sont pas journalisés.

```bash
docker compose logs -f api                                   # en direct
docker compose logs --since 1h api | grep '"level":"error"'  # erreurs de la dernière heure
```

En développement, `LOG_FORMAT=text` (par défaut hors production) garde les journaux en couleur.

Les journaux Docker tournent avec le pilote par défaut du serveur : régler `log-opts` (`max-size`,
`max-file`) dans `/etc/docker/daemon.json` à la préparation du serveur ([`EXPLOITATION.md`](EXPLOITATION.md#préparer-le-serveur-une-fois)).

## Suivi des erreurs (Sentry)

Deux projets Sentry dans la **région UE** (`*.ingest.de.sentry.io`) : un pour l'API, un pour le site. Sans
DSN, rien n'est envoyé.

| Variable | Où | Rôle |
| --- | --- | --- |
| `SENTRY_DSN` | `api.env` | Projet de l'API |
| `SITE_SENTRY_DSN` | `.env` de la pile | Projet du site (serveur Next.js seulement) |
| `SENTRY_ENVIRONMENT` | `.env` de la pile | `production` ou `staging` (recette), pour séparer les deux dans Sentry |
| `APP_VERSION` | fixé par `compose.yml` (`VERSION`) | Version de chaque erreur |

**Ce qui est envoyé** : le type et le message de l'erreur, sa pile d'appels, la version, l'environnement et
quelques étiquettes techniques :

| Source | Étiquettes |
| --- | --- |
| Requête de l'API en erreur 500 (erreur inattendue) | `source=http` |
| Travail de la file en échec après sa dernière tentative | `source=job`, `job` (nom du travail) |
| Page, route ou action du site en erreur côté serveur (`src/instrumentation.ts`) | `source=site`, `method`, `route` (modèle : `/vehicules/[id]`), `routeType` |
| Exception ou promesse rejetée non rattrapée | — |

**Ce qui ne l'est pas** : adresse demandée, paramètres, en-têtes, cookies, corps, compte, adresse IP,
nom du serveur, fil d'Ariane. Le SDK (`@sentry/node`) est réglé sans collecte (`dataCollection`), sans
intégrations automatiques ni traces, et chaque événement est nettoyé avant l'envoi (`scrubEvent`). Les
erreurs 4xx (saisie, droits, introuvable) ne remontent pas. Rien n'est installé dans le navigateur, pour
garder le site léger sur mobile.

Réglages du projet dans Sentry : *Data Scrubbing* et *Prevent Storing of IP Addresses* activés, alertes
par e-mail à l'équipe sur toute nouvelle erreur et sur une erreur qui revient.

## Surveillance externe

Service à créer de votre côté (par exemple Better Stack, ou UptimeRobot avec Healthchecks.io), avec des
contrôles **chaque minute** depuis plusieurs régions et des alertes par **e-mail et SMS** à l'équipe :

| Contrôle | Adresse | Attendu |
| --- | --- | --- |
| API | `https://<domaine>/api/v1/health` | 200, `"status":"ok"` (base et Redis joignables) |
| Site | `https://<domaine>/` | 200 |
| Certificat | `https://<domaine>` | Expire dans plus de 14 jours |
| Sauvegarde de la base | Signal `BACKUP_PING_URL` | Toutes les 6 heures (marge : 1 heure) |
| Rotation des sauvegardes | Signal `PRUNE_PING_URL` | Chaque jour (rotation à 3 h 30, vérification le dimanche à 4 h ; marge : 2 heures) |
| Copie des fichiers | Signal `FILES_PING_URL` | Chaque jour (marge : 2 heures) |
| Restauration vérifiée | Signal `RESTORE_CHECK_PING_URL` | Chaque mois (marge : 1 jour) |

Les signaux des sauvegardes sont des adresses fournies par le service (« heartbeat » ou « cron job »).
Le conteneur `backup` appelle l'adresse quand un travail réussit et l'adresse suivie de `/fail` quand il
échoue ; sans appel dans le délai, le service alerte aussi. Ce fonctionnement est celui de Better Stack et de
Healthchecks.io.

La recette (`recette.<domaine>`) a les mêmes contrôles, avec des alertes par e-mail seulement.

## Alerte de l'opératrice

Chaque heure (à la 10e minute, heure du Bénin), le travail `operator-alerts` regarde les files du tableau
de bord (`OperatorAlertsService`, `backend/src/admin/operator-alerts.ts`). Une file est **en retard** :

| File | Retard |
| --- | --- |
| Identités et permis, agences, véhicules à vérifier | Plus ancien dossier en attente depuis **24 h** |
| Litiges | Au moins une décision dont l'échéance est passée |
| Avis signalés | Plus ancien signalement en attente depuis **48 h** |
| Virements à corriger | Plus ancien virement à corriger depuis **2 h** |
| Paiements mis de côté | Plus ancien depuis **24 h** |

S'il y en a, un e-mail part vers chaque compte `ADMIN` actif dont l'adresse est confirmée : nombre et
ancienneté par file, lien vers `/compte/administration`, aucune donnée personnelle. Le même ensemble de
files n'est renvoyé qu'une fois par jour ; une nouvelle file en retard déclenche un e-mail tout de suite
(clé Redis `alerts:operator:last`).

## À vérifier après la mise en ligne

- Une erreur volontaire apparaît dans Sentry, sans adresse ni en-têtes (recette).
- L'arrêt de l'API déclenche l'alerte SMS en moins de 3 minutes, et son retour la clôt.
- Un signal `/fail` envoyé à la main déclenche l'alerte des sauvegardes.
