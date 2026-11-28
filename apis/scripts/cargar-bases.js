#!/usr/bin/env node
/**
 * Crea (si no existen) las bases tickets_db y activos_db en un PostgreSQL local y carga
 * los datos ficticios de prueba de la carpeta bases-de-datos/. No necesita psql.
 *
 *   npm run bd:cargar                              (usa DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD de tickets-service/.env)
 *   npm run bd:cargar -- --db-password=MiClave     (o indique los datos de conexión)
 *
 * ATENCIÓN: reemplaza el contenido de ambas bases por los datos de prueba.
 */
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const raiz = path.resolve(__dirname, '..');
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
);

function leerEnv(archivo) {
  if (!fs.existsSync(archivo)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(archivo, 'utf8')
      .split(/\r?\n/)
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
  );
}

const env = leerEnv(path.join(raiz, 'tickets-service', '.env'));
// Cuenta administradora de PostgreSQL (crea bases y la cuenta de la aplicación)
const conexion = {
  host: args['db-host'] ?? env.DB_HOST ?? 'localhost',
  port: Number(args['db-port'] ?? env.DB_PORT ?? 5432),
  user: args['db-user'] ?? env.DB_ADMIN_USERNAME ?? 'postgres',
  password: args['db-password'] ?? env.DB_ADMIN_PASSWORD ?? 'postgres',
};
// Cuenta propia del Servicio de Tickets, sin privilegios (Row Level Security)
const cuentaTickets = {
  usuario: env.DB_USERNAME && env.DB_USERNAME !== conexion.user ? env.DB_USERNAME : 'danyris_tickets',
  password: env.DB_USERNAME && env.DB_USERNAME !== conexion.user ? env.DB_PASSWORD : 'danyris_tickets_local',
};

const BASES = [
  { nombre: 'tickets_db', archivo: 'tickets_db.sql' },
  { nombre: 'activos_db', archivo: 'activos_db.sql' },
];

async function main() {
  console.log(`Conectando a PostgreSQL en ${conexion.host}:${conexion.port} como ${conexion.user}...`);
  const admin = new Client({ ...conexion, database: 'postgres' });
  try {
    await admin.connect();
  } catch (e) {
    console.error(`\nNo se pudo conectar: ${e.message}`);
    console.error('Verifique que PostgreSQL esté en ejecución y que la clave sea correcta:');
    console.error('  npm run bd:cargar -- --db-password=SuClave');
    process.exit(1);
  }
  const rol = await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [cuentaTickets.usuario]);
  const clave = String(cuentaTickets.password).replace(/'/g, "''");
  const atributos = `LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '${clave}'`;
  await admin.query(`${rol.rowCount ? 'ALTER' : 'CREATE'} ROLE "${cuentaTickets.usuario}" ${atributos}`);
  console.log(`  ${rol.rowCount ? '=' : '+'} cuenta ${cuentaTickets.usuario} (sin privilegios, para Row Level Security)`);
  for (const b of BASES) {
    const existe = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [b.nombre]);
    if (existe.rowCount === 0) {
      await admin.query(`CREATE DATABASE "${b.nombre}" ENCODING 'UTF8'`);
      console.log(`  + base ${b.nombre} creada`);
    }
  }
  await admin.end();

  for (const b of BASES) {
    const sql = fs.readFileSync(path.join(raiz, 'bases-de-datos', b.archivo), 'utf8');
    const cliente = new Client({ ...conexion, database: b.nombre });
    await cliente.connect();
    cliente.on('notice', () => undefined); // silencia los avisos "no existe, se omite"
    await cliente.query(sql);
    await cliente.query("SELECT pg_catalog.set_config('search_path', 'public', false)");
    const tablas = await cliente.query(
      "SELECT relname, n_live_tup FROM pg_stat_user_tables WHERE schemaname = 'public' ORDER BY relname",
    );
    const conteos = [];
    for (const t of tablas.rows) {
      const r = await cliente.query(`SELECT count(*)::int AS n FROM "${t.relname}"`);
      conteos.push(`${t.relname}=${r.rows[0].n}`);
    }
    await cliente.end();
    console.log(`  ✓ ${b.nombre} cargada (${conteos.join(', ')})`);
  }
  console.log('\nDatos de prueba listos. Las contraseñas y el segundo factor están en Keycloak (ver README).');
}

main().catch((e) => {
  console.error('\nError al cargar las bases:', e.message);
  process.exit(1);
});
