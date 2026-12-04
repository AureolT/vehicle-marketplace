#!/bin/sh
# shellcheck shell=busybox
# Sauvegarde de la base : pg_dump au format personnalisé, chiffré par restic et envoyé au second stockage.
# restic échoue si pg_dump échoue (--stdin-from-command).
# shellcheck source=lib.sh
. /usr/local/lib/dohoun-backup/lib.sh
setup_backup_storage
require_database

dump() {
  # shellcheck disable=SC2086
  restic backup $RESTIC_SELECTION --quiet --stdin-filename "$DUMP_NAME" --stdin-from-command -- \
    pg_dump --format=custom --compress=6
}

run_job sauvegarde-base "${BACKUP_PING_URL:-}" dump
