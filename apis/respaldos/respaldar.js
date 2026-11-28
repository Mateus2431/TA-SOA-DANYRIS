#!/usr/bin/env node
'use strict';
/**
 * Respaldos automáticos cifrados de DANYRIS (apartado 7.9 del plan de seguridad, control 8.13).
 *
 *   node respaldar.js --una-vez       un respaldo y termina (código ≠ 0 si falla)
 *   node respaldar.js --programado    respaldo al iniciar y luego cada RESPALDO_INTERVALO_MINUTOS
 *
 * Cada ejecución crea la carpeta <destino>/<AAAAMMDDTHHMMSSZ>/ con:
 *   tickets.dump.enc, activos.dump.enc, keycloak.dump.enc   pg_dump -Fc de cada base, cifrado AES-256-GCM
 *   adjuntos.tar.enc                                        archivos adjuntos de los tickets, cifrado
 *   manifiesto.json                                         huellas, conteos de filas, algoritmos, versiones
 *   manifiesto.json.sig + firma-respaldos.crt               firma ECDSA P-384/SHA-384 del manifiesto
 *   SHA256SUMS, SHA512SUMS                                  verificables con sha256sum -c / sha512sum -c
 *
 * - La cuenta que respalda (danyris_respaldo) solo lee (pg_read_all_data) y es distinta de las cuentas
 *   de la aplicación y de administración; las conexiones usan TLS con verificación completa.
 * - Las filas contadas y el volcado salen de la MISMA instantánea (pg_export_snapshot), de modo que la
 *   prueba de restauración puede exigir que los conteos coincidan exactamente.
 * - El respaldo se escribe en una carpeta temporal y se publica al final (nunca queda uno a medias).
 * - Tras cada respaldo se aplica la retención y se replica en RESPALDO_COPIA_DIR (segunda copia, 3-2-1).
 */
const { spawn } = require('child_process');
const { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync, appendFileSync, readFileSync, copyFileSync } = require('fs');
const { hostname } = require('os');
const { join } = require('path');
const { Client } = require('pg');
const { cifrar, claveMaestra, ALGORITMO, KDF } = require('./lib/cifrado');
const { cargar, tlsPg } = require('./lib/config');
const { firmar } = require('./lib/firma');
const { aConservar, nombreDe } = require('./lib/retencion');

/** Conteo exacto de filas de cada tabla del esquema public (para comparar al restaurar). */
const SQL_CONTEOS = `
  SELECT c.relname AS tabla,
         (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint AS filas
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r', 'p') AND n.nspname = 'public'
  ORDER BY 1`;

const log = (...a) => console.log(new Date().toISOString(), ...a);

function esperar(proc, nombre) {
  let error = '';
  proc.stderr.on('data', (d) => (error += d));
  return new Promise((ok, mal) => {
    proc.on('error', mal);
    proc.on('close', (c) => (c === 0 ? ok() : mal(new Error(`${nombre} terminó con código ${c}: ${error.trim().slice(0, 500)}`))));
  });
}

async function respaldarBase(cfg, b, carpeta, maestra) {
  const password = cfg.password();
  const cliente = new Client({ host: b.host, port: b.puerto, user: cfg.usuario, password, database: b.base, ssl: tlsPg(b.host) });
  await cliente.connect();
  try {
    await cliente.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows: [{ s: instantanea }] } = await cliente.query('SELECT pg_export_snapshot() AS s');
    const { rows: [{ v: version }] } = await cliente.query('SHOW server_version');
    const { rows: [{ cifrado }] } = await cliente.query(
      'SELECT CASE WHEN ssl THEN version || \' \' || cipher ELSE \'sin TLS\' END AS cifrado FROM pg_stat_ssl WHERE pid = pg_backend_pid()',
    );
    const conteos = Object.fromEntries((await cliente.query(SQL_CONTEOS)).rows.map((r) => [r.tabla, Number(r.filas)]));
    const nombre = `${b.alias}.dump`;
    const proc = spawn(
      'pg_dump',
      ['--format=custom', '--no-password', `--snapshot=${instantanea}`, '-h', b.host, '-p', String(b.puerto), '-U', cfg.usuario, '-d', b.base],
      { env: { ...process.env, PGPASSWORD: password }, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const terminado = esperar(proc, `pg_dump ${b.base}`);
    const r = await cifrar(proc.stdout, join(carpeta, `${nombre}.enc`), maestra, nombre, cfg.iteraciones);
    await terminado;
    await cliente.query('COMMIT');
    return {
      archivo: {
        nombre: `${nombre}.enc`,
        contenido: `pg_dump --format=custom de ${b.base} (${b.host})`,
        nombreLogico: nombre,
        base: b.base,
        alias: b.alias,
        versionServidor: version,
        conexion: cifrado,
        bytes: r.cifrado.bytes,
        sha256: r.cifrado.sha256,
        sha512: r.cifrado.sha512,
        original: { bytes: r.original.bytes, sha512: r.original.sha512 },
      },
      conteos,
    };
  } finally {
    await cliente.end().catch(() => undefined);
  }
}

function contarArchivos(dir) {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) n += contarArchivos(join(dir, e.name));
    else if (e.isFile()) n += 1;
  }
  return n;
}

async function respaldarAdjuntos(cfg, carpeta, maestra) {
  const nombre = 'adjuntos.tar';
  const archivos = contarArchivos(cfg.adjuntos);
  const proc = spawn('tar', ['-C', cfg.adjuntos, '-cf', '-', '.'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const terminado = esperar(proc, 'tar');
  const r = await cifrar(proc.stdout, join(carpeta, `${nombre}.enc`), maestra, nombre, cfg.iteraciones);
  await terminado;
  return {
    nombre: `${nombre}.enc`,
    contenido: `archivos adjuntos (${archivos})`,
    nombreLogico: nombre,
    archivosIncluidos: archivos,
    bytes: r.cifrado.bytes,
    sha256: r.cifrado.sha256,
    sha512: r.cifrado.sha512,
    original: { bytes: r.original.bytes, sha512: r.original.sha512 },
  };
}

function aplicarRetencion(dir) {
  if (!dir || !existsSync(dir)) return [];
  const carpetas = readdirSync(dir).filter((n) => /^\d{8}T\d{6}Z$/.test(n));
  const conservar = aConservar(carpetas);
  const eliminadas = carpetas.filter((n) => !conservar.has(n));
  for (const n of eliminadas) rmSync(join(dir, n), { recursive: true, force: true });
  return eliminadas;
}

async function respaldar(cfg = cargar()) {
  const inicio = new Date();
  const nombre = nombreDe(inicio);
  mkdirSync(cfg.destino, { recursive: true });
  const parcial = join(cfg.destino, `.${nombre}.parcial`);
  const final = join(cfg.destino, nombre);
  rmSync(parcial, { recursive: true, force: true });
  mkdirSync(parcial, { recursive: true, mode: 0o700 });
  try {
    const maestra = claveMaestra(...cfg.clave());
    const archivos = [];
    const conteos = {};
    for (const b of cfg.bases) {
      const r = await respaldarBase(cfg, b, parcial, maestra);
      archivos.push(r.archivo);
      conteos[b.alias] = r.conteos;
      log(`  ${r.archivo.nombre}: ${r.archivo.bytes} bytes · ${Object.values(r.conteos).reduce((a, n) => a + n, 0)} filas · ${r.archivo.conexion}`);
    }
    if (cfg.adjuntos && existsSync(cfg.adjuntos)) {
      const a = await respaldarAdjuntos(cfg, parcial, maestra);
      archivos.push(a);
      log(`  ${a.nombre}: ${a.archivosIncluidos} archivos · ${a.bytes} bytes`);
    }
    const manifiesto = {
      formato: 'danyris-respaldo/1',
      respaldo: nombre,
      inicio: inicio.toISOString(),
      fin: new Date().toISOString(),
      origen: hostname(),
      cifrado: { algoritmo: ALGORITMO, derivacion: KDF, iteraciones: cfg.iteraciones, custodios: ['DBA', 'RSI'] },
      firma: { algoritmo: 'ECDSA-P384-SHA384', archivo: 'manifiesto.json.sig', certificado: 'firma-respaldos.crt' },
      archivos,
      conteos,
      verificacion: [
        'sha256sum -c SHA256SUMS && sha512sum -c SHA512SUMS',
        'openssl x509 -in firma-respaldos.crt -pubkey -noout > firma.pub',
        'openssl dgst -sha384 -verify firma.pub -signature manifiesto.json.sig manifiesto.json',
      ],
    };
    const texto = Buffer.from(JSON.stringify(manifiesto, null, 2) + '\n', 'utf8');
    writeFileSync(join(parcial, 'manifiesto.json'), texto);
    if (cfg.firma.clave && cfg.firma.certificado) {
      writeFileSync(join(parcial, 'manifiesto.json.sig'), firmar(texto, cfg.firma.clave));
      copyFileSync(cfg.firma.certificado, join(parcial, 'firma-respaldos.crt'));
    } else {
      throw new Error('Falta la clave de firma de respaldos (RESPALDO_FIRMA_CLAVE_FILE y RESPALDO_FIRMA_CERT_FILE).');
    }
    writeFileSync(join(parcial, 'SHA256SUMS'), archivos.map((a) => `${a.sha256}  ${a.nombre}\n`).join(''));
    writeFileSync(join(parcial, 'SHA512SUMS'), archivos.map((a) => `${a.sha512}  ${a.nombre}\n`).join(''));
    renameSync(parcial, final);

    const eliminadas = aplicarRetencion(cfg.destino);
    if (cfg.copia) {
      mkdirSync(cfg.copia, { recursive: true });
      cpSync(final, join(cfg.copia, nombre), { recursive: true });
      eliminadas.push(...aplicarRetencion(cfg.copia).map((n) => `copia/${n}`));
    }
    const bytes = archivos.reduce((s, a) => s + a.bytes, 0);
    const registro = { respaldo: nombre, estado: 'correcto', inicio: manifiesto.inicio, fin: manifiesto.fin, bytes, archivos: archivos.length, copia: Boolean(cfg.copia), eliminadosPorRetencion: eliminadas };
    appendFileSync(join(cfg.destino, 'registro.jsonl'), JSON.stringify(registro) + '\n');
    writeFileSync(join(cfg.destino, 'ultimo.json'), JSON.stringify(registro, null, 2));
    log(`Respaldo ${nombre} correcto (${bytes} bytes cifrados${cfg.copia ? ', replicado en la segunda copia' : ''}).`);
    return { ...registro, carpeta: final };
  } catch (e) {
    rmSync(parcial, { recursive: true, force: true });
    const registro = { respaldo: nombre, estado: 'fallido', inicio: inicio.toISOString(), fin: new Date().toISOString(), error: e.message };
    appendFileSync(join(cfg.destino, 'registro.jsonl'), JSON.stringify(registro) + '\n');
    writeFileSync(join(cfg.destino, 'fallo.json'), JSON.stringify(registro, null, 2));
    // Un respaldo fallido debe generar una alerta (7.9.6): queda en el registro y en la salida de error.
    console.error(`${new Date().toISOString()} ALERTA: el respaldo ${nombre} falló: ${e.message}`);
    throw e;
  }
}

/** Para el healthcheck del contenedor: el último respaldo correcto no debe ser más antiguo que 2 intervalos. */
function saludable(cfg = cargar()) {
  try {
    const u = JSON.parse(readFileSync(join(cfg.destino, 'ultimo.json'), 'utf8'));
    return Date.now() - Date.parse(u.fin) < 2 * cfg.intervaloMin * 60_000 + 5 * 60_000;
  } catch {
    // Aún no hay respaldos: el contenedor está sano durante el primer intervalo.
    return process.uptime() < cfg.intervaloMin * 60 + 300;
  }
}

if (require.main === module) {
  const cfg = cargar();
  if (process.argv.includes('--salud')) process.exit(saludable(cfg) ? 0 : 1);
  if (process.argv.includes('--programado')) {
    const espera = Number(process.env.RESPALDO_ESPERA_INICIAL_SEGUNDOS ?? 30);
    log(`Respaldos programados cada ${cfg.intervaloMin} min (primero en ${espera} s) → ${cfg.destino}${cfg.copia ? ` y ${cfg.copia}` : ''}`);
    const ciclo = () => respaldar(cfg).catch(() => undefined);
    setTimeout(() => {
      void ciclo();
      setInterval(ciclo, cfg.intervaloMin * 60_000);
    }, espera * 1000);
  } else {
    respaldar(cfg).then(
      (r) => {
        if (process.argv.includes('--json')) console.log(JSON.stringify(r));
      },
      () => process.exit(1),
    );
  }
}

module.exports = { respaldar, aplicarRetencion, saludable };
