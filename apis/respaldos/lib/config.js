'use strict';
/** Configuración del servicio de respaldos a partir de variables de entorno y secretos de Docker. */
const { readFileSync } = require('fs');

function secreto(nombre, obligatorio = true) {
  const archivo = process.env[`${nombre}_FILE`];
  if (archivo) return readFileSync(archivo, 'utf8').trim();
  if (process.env[nombre]) return process.env[nombre];
  if (obligatorio) throw new Error(`Falta el secreto ${nombre}_FILE (o ${nombre}).`);
  return undefined;
}

/**
 * RESPALDO_BASES="tickets=db-tickets:5432/tickets_db,activos=db-activos:5432/activos_db,keycloak=db-keycloak:5432/keycloak_db"
 */
function bases(texto = process.env.RESPALDO_BASES ?? '') {
  return texto
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^([\w-]+)=([^:/]+):(\d+)\/([\w-]+)$/.exec(s);
      if (!m) throw new Error(`RESPALDO_BASES: entrada inválida "${s}" (formato alias=host:puerto/base).`);
      return { alias: m[1], host: m[2], puerto: Number(m[3]), base: m[4] };
    });
}

function tlsPg(host) {
  const modo = process.env.PGSSLMODE ?? 'verify-full';
  if (modo === 'disable') return false;
  const ca = process.env.PGSSLROOTCERT ? readFileSync(process.env.PGSSLROOTCERT, 'utf8') : undefined;
  return { ca, rejectUnauthorized: modo === 'verify-full' || modo === 'verify-ca', servername: host };
}

function cargar() {
  return {
    destino: process.env.RESPALDO_DESTINO ?? '/respaldos',
    copia: process.env.RESPALDO_COPIA_DIR || null,
    intervaloMin: Number(process.env.RESPALDO_INTERVALO_MINUTOS ?? 60),
    adjuntos: process.env.RESPALDO_ADJUNTOS_DIR || null,
    bases: bases(),
    usuario: process.env.RESPALDO_DB_USUARIO ?? 'danyris_respaldo',
    password: () => secreto('RESPALDO_DB_PASSWORD'),
    clave: () => [secreto('RESPALDO_CLAVE_DBA'), secreto('RESPALDO_CLAVE_RSI')],
    firma: { clave: process.env.RESPALDO_FIRMA_CLAVE_FILE, certificado: process.env.RESPALDO_FIRMA_CERT_FILE },
    ca: process.env.RESPALDO_CA_FILE ?? process.env.PGSSLROOTCERT,
    iteraciones: Number(process.env.RESPALDO_PBKDF2_ITERACIONES ?? 210_000),
  };
}

module.exports = { cargar, secreto, bases, tlsPg };
