#!/bin/sh
# Exécuté une seule fois, à la création du volume PostgreSQL.
# Crée la base dédiée aux tests d'intégration du backend.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
	CREATE DATABASE "$POSTGRES_TEST_DB" OWNER "$POSTGRES_USER";
EOSQL
