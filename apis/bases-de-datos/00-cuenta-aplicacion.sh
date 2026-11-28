#!/bin/sh
# Docker Compose: crea la cuenta de la aplicación del Servicio de Tickets antes de cargar los datos.
# Se ejecuta solo la primera vez (volumen vacío). La cuenta NO es superusuario ni tiene BYPASSRLS,
# así las políticas de Row Level Security de tickets_db también se aplican a la API.
set -e
# Sin valor por defecto (control 8.7): la contraseña llega como secreto de Docker (npm run preparar).
CLAVE="${TICKETS_DB_PASSWORD:-}"
if [ -n "$TICKETS_DB_PASSWORD_FILE" ] && [ -f "$TICKETS_DB_PASSWORD_FILE" ]; then
  CLAVE="$(cat "$TICKETS_DB_PASSWORD_FILE")"
fi
if [ -z "$CLAVE" ]; then
  echo "00-cuenta-aplicacion.sh: falta TICKETS_DB_PASSWORD_FILE (ejecute npm run preparar)." >&2
  exit 1
fi
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -v clave="$CLAVE" <<'SQL'
SELECT format('CREATE ROLE danyris_tickets LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD %L', :'clave')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'danyris_tickets')
\gexec
SQL
