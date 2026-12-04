#!/bin/sh
# shellcheck shell=busybox
# Restauration vérifiée : la dernière sauvegarde est restaurée dans une base temporaire du même serveur,
# comparée à la base en service, puis supprimée. Lancée chaque mois et à la demande :
#   docker compose run --rm backup restore-check
# Seuls des nombres sont journalisés (tables, migrations, lignes), jamais de contenu.
# shellcheck source=lib.sh
. /usr/local/lib/dohoun-backup/lib.sh
setup_backup_storage
require_database

CHECK_DB=${RESTORE_CHECK_DATABASE:-dohoun_restauration}
# Pas de NOTICE de PostgreSQL dans le journal (« la base n’existe pas, ignorée »).
export PGOPTIONS="-c client_min_messages=warning"

count() {
  # $1 : base ; $2 : requête renvoyant un nombre.
  psql --dbname="$1" --no-psqlrc --tuples-only --no-align --quiet --command="$2"
}

drop_check_db() {
  dropdb --if-exists --maintenance-db="$PGDATABASE" "$CHECK_DB"
}

check() {
  drop_check_db
  trap drop_check_db EXIT
  createdb --maintenance-db="$PGDATABASE" "$CHECK_DB"
  # shellcheck disable=SC2086
  snapshot=$(restic snapshots $RESTIC_SELECTION --latest 1 --compact | awk 'NR == 3 { print $1 " du " $2 " " $3 }')
  log info "restauration de la sauvegarde $snapshot"
  # shellcheck disable=SC2086
  restic dump $RESTIC_SELECTION latest "$DUMP_NAME" \
    | pg_restore --dbname="$CHECK_DB" --no-owner --no-privileges --exit-on-error

  tables_sql="select count(*) from information_schema.tables where table_schema = 'public'"
  migrations_sql="select count(*) from _prisma_migrations where finished_at is not null"
  restored_tables=$(count "$CHECK_DB" "$tables_sql")
  live_tables=$(count "$PGDATABASE" "$tables_sql")
  restored_migrations=$(count "$CHECK_DB" "$migrations_sql")
  live_migrations=$(count "$PGDATABASE" "$migrations_sql")
  log info "tables $restored_tables sur $live_tables, migrations $restored_migrations sur $live_migrations"
  if [ "$restored_tables" -eq 0 ] || [ "$restored_migrations" -eq 0 ]; then
    log error "sauvegarde vide"
    return 1
  fi
  if [ "$restored_migrations" -gt "$live_migrations" ]; then
    log error "la sauvegarde a plus de migrations que la base en service"
    return 1
  fi
  for table in users bookings payments ledger_entries audit_events; do
    restored=$(count "$CHECK_DB" "select count(*) from $table")
    live=$(count "$PGDATABASE" "select count(*) from $table")
    log info "$table : $restored lignes restaurées, $live en service"
  done
}

run_job verification-restauration "${RESTORE_CHECK_PING_URL:-}" check
