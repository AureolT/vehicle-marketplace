#!/bin/sh
# shellcheck shell=busybox
# Restauration de la base en service à partir d'une sauvegarde (procédure : documentation/SAUVEGARDES.md).
# REMPLACE toutes les données : l'API doit être arrêtée.
#   docker compose stop api site
#   docker compose run --rm backup restore-database latest --confirmer
# $1 : identifiant de la sauvegarde (restic snapshots) ou « latest ».
# shellcheck source=lib.sh
. /usr/local/lib/dohoun-backup/lib.sh
setup_backup_storage
require_database

snapshot=${1:-}
if [ -z "$snapshot" ] || [ "${2:-}" != "--confirmer" ]; then
  log error "usage : restore-database <sauvegarde|latest> --confirmer"
  exit 64
fi

restore() {
  # shellcheck disable=SC2086
  restic dump $RESTIC_SELECTION "$snapshot" "$DUMP_NAME" \
    | pg_restore --dbname="$PGDATABASE" --clean --if-exists --no-owner --no-privileges \
      --single-transaction --exit-on-error
}

run_job restauration-base "" restore
