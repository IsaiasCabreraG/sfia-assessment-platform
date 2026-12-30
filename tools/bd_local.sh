#!/usr/bin/env bash
# PostgreSQL local y desechable para el prototipo del Sprint 3 (puerto 5440). No toca la BD de desarrollo.
#   bash tools/bd_local.sh iniciar | detener | crear   (crear: desde cero, con una copia de los datos de desarrollo)
set -eo pipefail
cd "$(dirname "$0")/.."
BIN=/usr/lib/postgresql/16/bin
DATOS="$HOME/.cache/tesis-sprint3-pg"
set -a; source .env; set +a
iniciar() { "$BIN/pg_ctl" -D "$DATOS" status >/dev/null 2>&1 || "$BIN/pg_ctl" -D "$DATOS" -l "$DATOS/pg.log" -o "-p $DB_PORT -k $DATOS -c listen_addresses=localhost" -w start >/dev/null; }
case "${1:-iniciar}" in
  iniciar) iniciar; echo "BD local en localhost:$DB_PORT" ;;
  detener) "$BIN/pg_ctl" -D "$DATOS" -m fast stop ;;
  crear)
    [ -d "$DATOS" ] && { "$BIN/pg_ctl" -D "$DATOS" -m fast stop >/dev/null 2>&1 || true; rm -rf "$DATOS"; }
    "$BIN/initdb" -D "$DATOS" -U postgres --auth-local=trust --auth-host=scram-sha-256 -E UTF8 >/dev/null
    iniciar
    "$BIN/psql" -h "$DATOS" -p "$DB_PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -v u="$DB_USER" -v p="$DB_PASSWORD" -v d="$DB_NAME" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'u', :'p') \gexec
SELECT format('CREATE DATABASE %I OWNER %I', :'d', :'u') \gexec
SQL
    # Copia (solo lectura) de la BD de desarrollo, tomada del .env del proyecto.
    ORIGEN=/mnt/c/Users/isaia/Repositorios/Tesis/.env
    ( set -a; source "$ORIGEN"; PGPASSWORD="$DB_PASSWORD" "$BIN/pg_dump" -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" --no-owner --no-privileges ) \
      | PGPASSWORD="$DB_PASSWORD" "$BIN/psql" -h localhost -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -q -v ON_ERROR_STOP=1 >/dev/null
    for f in db/migrations/005_ejecuciones_paso2.sql db/migrations/006_runtime_correccion.sql; do
      [ -f "$f" ] && PGPASSWORD="$DB_PASSWORD" "$BIN/psql" -h localhost -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null
    done
    echo "BD local creada en localhost:$DB_PORT" ;;
esac
