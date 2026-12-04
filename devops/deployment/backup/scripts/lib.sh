# shellcheck shell=busybox
# Fonctions communes des scripts de sauvegarde. Rien de personnel n'est journalisé : ni contenu de la base
# ni nom de fichier, seulement l'étape et son résultat.
set -eu -o pipefail

log() {
  # $1 : niveau (info, error) ; $2 : message sans guillemets.
  printf '{"level":"%s","time":"%s","job":"%s","message":"%s"}\n' \
    "$1" "$(date -Iseconds)" "${JOB:-backup}" "$2"
}

require() {
  for name in "$@"; do
    eval "value=\${$name:-}"
    if [ -z "$value" ]; then
      log error "variable $name manquante"
      exit 64
    fi
  done
}

# Signal envoyé au service de surveillance (Healthchecks, Better Stack…) : l'adresse seule quand le
# travail a réussi, suivie de /fail quand il a échoué. Une absence de signal déclenche aussi l'alerte.
ping() {
  [ -n "${1:-}" ] || return 0
  curl -fsS -m 10 --retry 3 -o /dev/null "$1${2:-}" || log error "signal de surveillance non envoyé"
}

# Exécute un travail ($3…), le journalise et prévient la surveillance ($2 : adresse de signal).
run_job() {
  JOB=$1
  url=$2
  shift 2
  log info "début"
  started=$(date +%s)
  # Sous-shell hors d'un « if » : set -e y reste actif, la première commande en échec arrête le travail.
  set +e
  ("$@")
  status=$?
  set -e
  if [ "$status" -eq 0 ]; then
    log info "terminé en $(($(date +%s) - started)) s"
    ping "$url"
  else
    log error "échec (code $status)"
    ping "$url" /fail
    exit "$status"
  fi
}

# Second stockage (autre fournisseur ou autre région) : dépôt restic de la base, copie des fichiers.
setup_backup_storage() {
  require BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY RESTIC_PASSWORD
  export RESTIC_REPOSITORY="s3:${BACKUP_S3_ENDPOINT}/${BACKUP_S3_BUCKET}/postgres"
  export AWS_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID"
  export AWS_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY"
  export AWS_DEFAULT_REGION="${BACKUP_S3_REGION:-us-east-1}"
}

# Remotes rclone des fichiers : « source » (bucket des fichiers) et « copie » (copie chiffrée sur le second
# stockage), décrits par variables d'environnement, sans fichier de configuration.
setup_file_remotes() {
  require FILES_S3_ENDPOINT FILES_S3_BUCKET FILES_S3_ACCESS_KEY_ID FILES_S3_SECRET_ACCESS_KEY \
    FILES_ENCRYPTION_PASSWORD BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID \
    BACKUP_S3_SECRET_ACCESS_KEY

  # Remotes rclone décrits par variables d'environnement, sans fichier de configuration.
  export RCLONE_CONFIG=/dev/null
  export RCLONE_CONFIG_SOURCE_TYPE=s3
  export RCLONE_CONFIG_SOURCE_PROVIDER=Other
  export RCLONE_CONFIG_SOURCE_ENDPOINT="$FILES_S3_ENDPOINT"
  export RCLONE_CONFIG_SOURCE_REGION="${FILES_S3_REGION:-us-east-1}"
  export RCLONE_CONFIG_SOURCE_ACCESS_KEY_ID="$FILES_S3_ACCESS_KEY_ID"
  export RCLONE_CONFIG_SOURCE_SECRET_ACCESS_KEY="$FILES_S3_SECRET_ACCESS_KEY"
  export RCLONE_CONFIG_SOURCE_FORCE_PATH_STYLE="${FILES_S3_FORCE_PATH_STYLE:-false}"
  export RCLONE_CONFIG_SECOND_TYPE=s3
  export RCLONE_CONFIG_SECOND_PROVIDER=Other
  export RCLONE_CONFIG_SECOND_ENDPOINT="$BACKUP_S3_ENDPOINT"
  export RCLONE_CONFIG_SECOND_REGION="${BACKUP_S3_REGION:-us-east-1}"
  export RCLONE_CONFIG_SECOND_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID"
  export RCLONE_CONFIG_SECOND_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY"
  export RCLONE_CONFIG_SECOND_FORCE_PATH_STYLE="${BACKUP_S3_FORCE_PATH_STYLE:-false}"
  export RCLONE_CONFIG_COPIE_TYPE=crypt
  export RCLONE_CONFIG_COPIE_REMOTE="second:${BACKUP_S3_BUCKET}/fichiers"
  RCLONE_CONFIG_COPIE_PASSWORD=$(printf '%s' "$FILES_ENCRYPTION_PASSWORD" | rclone obscure -)
  export RCLONE_CONFIG_COPIE_PASSWORD
}

# Connexion à PostgreSQL : PGHOST, PGUSER, PGPASSWORD et PGDATABASE viennent de compose.yml.
require_database() {
  require PGHOST PGUSER PGPASSWORD PGDATABASE
}

# Sauvegardes de la base dans le dépôt : un seul hôte et une seule étiquette, pour que la rotation et la
# restauration ne visent qu'elles.
# shellcheck disable=SC2034 # utilisées par les scripts qui chargent ce fichier
RESTIC_SELECTION="--host dohoun --tag postgres"
# shellcheck disable=SC2034
DUMP_NAME=dohoun.dump
