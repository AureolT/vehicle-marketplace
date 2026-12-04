#!/bin/sh
# shellcheck shell=busybox
# Rotation des sauvegardes de la base (documentation/MISE_EN_PRODUCTION.md) : toutes celles des 7 derniers
# jours, puis une par jour sur 30 jours et une par mois sur 12 mois. Avec --check : relecture de 10 % des
# données du dépôt pour détecter une corruption.
# shellcheck source=lib.sh
. /usr/local/lib/dohoun-backup/lib.sh
setup_backup_storage

prune() {
  # shellcheck disable=SC2086
  restic forget $RESTIC_SELECTION --quiet --prune \
    --keep-within 7d --keep-daily 30 --keep-monthly 12
}

check() {
  restic check --quiet --read-data-subset=10%
}

if [ "${1:-}" = "--check" ]; then
  run_job verification-depot "${PRUNE_PING_URL:-}" check
else
  run_job rotation-sauvegardes "${PRUNE_PING_URL:-}" prune
fi
