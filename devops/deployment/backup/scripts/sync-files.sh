#!/bin/sh
# shellcheck shell=busybox
# Copie chiffrée du bucket des fichiers (photos, pièces, contrats) vers le second stockage, chaque nuit.
# Les noms et contenus sont chiffrés par rclone (FILES_ENCRYPTION_PASSWORD). Un fichier supprimé ou remplacé
# est gardé 30 jours dans supprimes/<date>, puis effacé : une donnée effacée quitte aussi la copie.
# shellcheck source=lib.sh
. /usr/local/lib/dohoun-backup/lib.sh
setup_file_remotes

KEEP_DELETED_DAYS=${KEEP_DELETED_DAYS:-30}

sync_files() {
  today=$(date +%F)
  rclone sync "source:${FILES_S3_BUCKET}" copie:actuels \
    --backup-dir "copie:supprimes/${today}" --checksum --stats-log-level NOTICE --log-level ERROR
  limit=$(date -d "@$(($(date +%s) - KEEP_DELETED_DAYS * 86400))" +%F)
  for day in $(rclone lsf --dirs-only copie:supprimes 2>/dev/null | tr -d /); do
    case "$day" in
      [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;;
      *) continue ;;
    esac
    if [ "$(echo "$day" | tr -d -)" -lt "$(echo "$limit" | tr -d -)" ]; then
      rclone purge "copie:supprimes/${day}" --log-level ERROR
    fi
  done
}

run_job copie-fichiers "${FILES_PING_URL:-}" sync_files
