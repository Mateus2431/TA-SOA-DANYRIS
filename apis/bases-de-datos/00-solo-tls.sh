#!/bin/sh
# Docker Compose (primera vez, volumen vacío): toda conexión por red debe usar TLS (apartado 7.8.1,
# tránsito interno). El socket local queda solo para los scripts de inicialización del contenedor.
set -e
cat > "$PGDATA/pg_hba.conf" <<'HBA'
# TYPE     DATABASE  USER  ADDRESS   METHOD
local      all       all             scram-sha-256
hostssl    all       all   all       scram-sha-256
hostnossl  all       all   all       reject
HBA
