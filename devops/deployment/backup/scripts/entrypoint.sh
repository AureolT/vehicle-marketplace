#!/bin/sh
# shellcheck shell=busybox
# Vérifie la configuration, crée le dépôt restic au premier démarrage, puis lance la commande demandée
# (par défaut le calendrier, crontab).
# shellcheck source=lib.sh
. /usr/local/lib/dohoun-backup/lib.sh
JOB=demarrage

setup_backup_storage
require_database
if ! restic cat config >/dev/null 2>&1; then
  log info "dépôt restic absent : création"
  restic init >/dev/null
fi
log info "dépôt restic prêt"
exec "$@"
