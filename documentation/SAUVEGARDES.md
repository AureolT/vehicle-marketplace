# Sauvegardes et restauration

Sauvegardes chiffrées de la base et des fichiers, restauration vérifiée (tâche 10.7). Décisions :
[`MISE_EN_PRODUCTION.md`](MISE_EN_PRODUCTION.md). Le service est `backup` dans
[`devops/deployment/compose.yml`](../devops/deployment/compose.yml), son image dans
[`devops/deployment/backup`](../devops/deployment/backup).

```mermaid
flowchart LR
    P[(PostgreSQL)] -- "pg_dump" --> B[backup<br/>restic, rclone]
    F[(Bucket des fichiers)] -- "lecture" --> B
    B -- "chiffré" --> O[(Second stockage<br/>autre fournisseur ou région)]
    B -- "réussite ou /fail" --> W[Surveillance]
```

## Ce qui est sauvegardé

| Quoi | Quand (heure du Bénin) | Comment | Conservation |
| --- | --- | --- | --- |
| Base PostgreSQL | 0 h, 6 h, 12 h, 18 h | `pg_dump` au format personnalisé, chiffré et dédupliqué par **restic**, dans `<bucket>/postgres` | Toutes celles des 7 derniers jours, puis une par jour sur 30 jours et une par mois sur 12 mois (rotation à 3 h 30) |
| Fichiers (photos, pièces, contrats) | 2 h | **rclone** copie le bucket, noms et contenus chiffrés, dans `<bucket>/fichiers/actuels` | Copie à jour ; un fichier supprimé ou remplacé est gardé 30 jours dans `fichiers/supprimes/<date>` |
| Dépôt restic | Dimanche 4 h | `restic check` relit 10 % des données | — |
| Restauration | Le 1er du mois, 5 h | `restore-check` (ci-dessous) | — |

Redis n'est pas sauvegardé : il ne garde que des files de travaux, des limites de débit et des états de
connexion, que l'API reconstruit (le balayage des paiements reprend les travaux manqués).

Une donnée effacée (compte supprimé, purge de conservation) disparaît des sauvegardes de la base à leur
rotation, 12 mois au plus, et de la copie des fichiers après 30 jours.

## Mise en place

1. Créer un bucket privé chez un **autre fournisseur ou dans une autre région** que le stockage des
   fichiers, et une clé limitée à ce bucket. Le versionnage ou le verrouillage d'objets du fournisseur, s'il
   existe, protège en plus contre un effacement par une clé volée.
2. Créer une clé **en lecture seule** sur le bucket des fichiers.
3. Générer les deux mots de passe de chiffrement (`openssl rand -base64 48`) et les ranger **aussi** dans
   le gestionnaire de mots de passe de l'équipe : sans eux, les sauvegardes sont illisibles.
4. Créer les quatre signaux dans le service de surveillance ([`SURVEILLANCE.md`](SURVEILLANCE.md#surveillance-externe)).
5. Sur le serveur :

```bash
cp backup.env.example backup.env && chmod 600 backup.env   # puis le remplir
docker compose up -d backup
docker compose logs backup        # « dépôt restic prêt » : dépôt créé au premier démarrage
docker compose run --rm backup backup-database
docker compose run --rm backup restore-check
```

Le conteneur tourne sans droits root, sur les réseaux `data` (PostgreSQL) et `egress` (sortie vers le
second stockage). Il ne joint pas l'API ni Redis.

## Restauration vérifiée

`restore-check` restaure la dernière sauvegarde dans une base temporaire (`dohoun_restauration`) du même
serveur PostgreSQL, la compare à la base en service puis la supprime :

- même nombre de tables, au moins une migration, pas plus de migrations que la base en service ;
- nombre de lignes des comptes, réservations, paiements, mouvements et journal d'audit, côte à côte.

Seuls des nombres sont journalisés. Lancée chaque mois par le calendrier, à la demande, et par la CI sur la
pile locale à chaque Pull Request (job « Images Docker et pile de production »).

**Avant l'ouverture de la bêta** : lancer `restore-check` sur la recette et sur la production, puis faire
une restauration complète sur la recette (ci-dessous) et vérifier le site.

## Restaurer la base (incident)

Remplace **toutes** les données de la base par celles de la sauvegarde choisie : ce qui a été fait depuis
est perdu (au plus 6 heures). Paiements et virements de cette période sont à rapprocher avec FeexPay.

```bash
docker compose run --rm backup restic snapshots --host dohoun --tag postgres   # sauvegardes disponibles
docker compose stop caddy site api
docker compose run --rm backup restore-database latest --confirmer      # ou l'identifiant d'une sauvegarde
docker compose up -d --wait
```

## Restaurer les fichiers

La copie est chiffrée par rclone : la lire demande `FILES_ENCRYPTION_PASSWORD`. Le plus simple est
d'utiliser l'image `backup`, qui décrit les stockages à partir de `backup.env` :

```bash
docker compose run --rm --entrypoint sh backup -c '
  . /usr/local/lib/dohoun-backup/lib.sh && setup_file_remotes
  rclone copy copie:actuels "source:${FILES_S3_BUCKET}" --dry-run'
```

Retirer `--dry-run` après vérification. Un fichier supprimé par erreur se retrouve dans
`copie:supprimes/<date>` pendant 30 jours. La clé du bucket des fichiers est en lecture seule : pour
restaurer, mettre temporairement une clé en écriture dans `backup.env`.

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `backup/Dockerfile` | Alpine 3.23, client PostgreSQL 17, restic, rclone, supercronic ; utilisateur `backup` |
| `backup/crontab` | Calendrier (heure du Bénin, `TZ=Africa/Porto-Novo`) |
| `backup/scripts/entrypoint.sh` | Vérifie la configuration, crée le dépôt restic au premier démarrage |
| `backup/scripts/backup-database.sh` | Sauvegarde de la base |
| `backup/scripts/prune-backups.sh` | Rotation ; `--check` pour vérifier le dépôt |
| `backup/scripts/sync-files.sh` | Copie chiffrée des fichiers et effacement des fichiers supprimés depuis 30 jours |
| `backup/scripts/restore-check.sh` | Restauration vérifiée |
| `backup/scripts/restore-database.sh` | Restauration de la base en service |
| `backup.env.example`, `backup.local.env.example` | Configuration en production, et sur un poste (RustFS) |
