#!/usr/bin/env node
/**
 * Prepara los archivos de configuración para ejecutar el proyecto SIN Docker.
 *
 *   npm run configurar                              (PostgreSQL local con usuario postgres / clave postgres)
 *   npm run configurar -- --db-password=MiClave     (si tu clave de PostgreSQL es otra)
 *   npm run configurar -- --db-port=5433 --forzar   (otro puerto; --forzar reescribe los .env existentes)
 *
 * Crea:
 *   tickets-service/.env, clientes-activos-service/.env, gateway/.env   (a partir de .env.example)
 *   ../tickets-front-main/.env.local                                     (servidor web: Keycloak y gateway)
 */
const fs = require('fs');
const path = require('path');

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
);
const forzar = args.forzar === 'true';
const raiz = path.resolve(__dirname, '..');

// --db-user/--db-password son la cuenta administradora de PostgreSQL (postgres). La cuenta propia de la
// aplicación del Servicio de Tickets (danyris_tickets, sin privilegios para que RLS tenga efecto) se crea sola.
const reemplazos = {
  ...(args['db-password'] ? { DB_PASSWORD: args['db-password'], DB_ADMIN_PASSWORD: args['db-password'] } : {}),
  ...(args['db-user'] ? { DB_USERNAME: args['db-user'], DB_ADMIN_USERNAME: args['db-user'] } : {}),
  ...(args['db-host'] ? { DB_HOST: args['db-host'] } : {}),
  ...(args['db-port'] ? { DB_PORT: args['db-port'] } : {}),
};

function escribir(destino, contenido) {
  if (fs.existsSync(destino) && !forzar) {
    console.log(`  = ${path.relative(raiz, destino)} ya existe (use --forzar para reescribirlo)`);
    return;
  }
  fs.writeFileSync(destino, contenido, 'utf8');
  console.log(`  + ${path.relative(raiz, destino)}`);
}

console.log('Configurando variables de entorno...');
for (const servicio of ['tickets-service', 'clientes-activos-service', 'gateway', 'semantic-service']) {
  const ejemplo = path.join(raiz, servicio, '.env.example');
  let contenido = fs.readFileSync(ejemplo, 'utf8');
  for (const [clave, valor] of Object.entries(reemplazos)) {
    // En el Servicio de Tickets, DB_USERNAME/DB_PASSWORD son de la cuenta sin privilegios: no se reemplazan.
    if (servicio === 'tickets-service' && (clave === 'DB_USERNAME' || clave === 'DB_PASSWORD')) continue;
    contenido = contenido.replace(new RegExp(`^${clave}=.*$`, 'm'), `${clave}=${valor}`);
  }
  escribir(path.join(raiz, servicio, '.env'), contenido);
}

const front = path.resolve(raiz, '..', 'tickets-front-main');
if (fs.existsSync(front)) {
  // .env.local tiene prioridad sobre .env en Next.js
  escribir(path.join(front, '.env.local'), fs.readFileSync(path.join(front, '.env.example'), 'utf8'));
} else {
  console.log('  ! No se encontró la carpeta ../tickets-front-main');
}
console.log('Listo.');
