#!/bin/sh
# Docker Compose (primera vez, volumen vacío): cuenta que usa el servicio de respaldos (apartado 7.9.3).
# Solo lee (pg_read_all_data) y omite RLS para que el volcado sea completo; no puede escribir ni es
# superusuario, y es distinta de las cuentas de la aplicación y de administración.
set -e
[ -n "$RESPALDO_DB_PASSWORD_FILE" ] && [ -f "$RESPALDO_DB_PASSWORD_FILE" ] || { echo "Sin RESPALDO_DB_PASSWORD_FILE: no se crea la cuenta de respaldos"; exit 0; }
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -v clave="$(cat "$RESPALDO_DB_PASSWORD_FILE")" <<'SQL'
SELECT format('CREATE ROLE danyris_respaldo LOGIN NOSUPERUSER BYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD %L', :'clave')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'danyris_respaldo')
\gexec
GRANT pg_read_all_data TO danyris_respaldo;
SQL
