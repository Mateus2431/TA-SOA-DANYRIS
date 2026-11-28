#!/usr/bin/env node
'use strict';
/**
 * Verificación y prueba de restauración de respaldos (apartados 7.9.3 y 7.9.4, Tabla 51).
 *
 *   node restaurar.js verificar [carpeta|--ultimo]
 *       Comprueba la firma del manifiesto (y que el certificado lo emitió la CA del laboratorio) y las
 *       huellas SHA-256/SHA-512 de cada archivo. No necesita la clave de cifrado.
 *
 *   node restaurar.js probar [carpeta|--ultimo] [--base tickets,activos,keycloak] [--conservar]
 *       Verifica, descifra y restaura cada base en una base AISLADA (<base>_restauracion) del mismo
 *       servidor, compara los conteos de filas con los del manifiesto, extrae los adjuntos y comprueba
 *       sus SHA-512 contra los registrados en la base restaurada. Genera un acta en <destino>/actas/.
 *       Si el archivo fue alterado o la clave es incorrecta, el cifrado autenticado lo detecta y falla.
 *
 * Se ejecuta con la cuenta del DBA (servicio "restauracion" de docker compose), no con la de respaldos.
 */
const { spawn } = require('child_process');
const { createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } = require('fs');
const { tmpdir } = require('os');
const { join, basename } = require('path');
const { Client } = require('pg');
const { descifrar, huellasArchivo, claveMaestra } = require('./lib/cifrado');
const { cargar, tlsPg } = require('./lib/config');
const { verificarFirma } = require('./lib/firma');
const { createHash } = require('crypto');

const SQL_CONTEOS = `
  SELECT c.relname AS tabla,
         (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint AS filas
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r', 'p') AND n.nspname = 'public'
  ORDER BY 1`;

function ultimo(destino) {
  const lista = readdirSync(destino).filter((n) => /^\d{8}T\d{6}Z$/.test(n)).sort();
  if (!lista.length) throw new Error(`No hay respaldos en ${destino}.`);
  return join(destino, lista[lista.length - 1]);
}

/** Integridad y autenticidad del respaldo, sin descifrarlo. */
async function verificar(carpeta, caArchivo) {
  const manifiestoBytes = readFileSync(join(carpeta, 'manifiesto.json'));
  const manifiesto = JSON.parse(manifiestoBytes.toString('utf8'));
  const firma = verificarFirma(
    manifiestoBytes,
    readFileSync(join(carpeta, 'manifiesto.json.sig')),
    readFileSync(join(carpeta, 'firma-respaldos.crt'), 'utf8'),
    caArchivo ? readFileSync(caArchivo, 'utf8') : undefined,
  );
  const archivos = [];
  for (const a of manifiesto.archivos) {
    const ruta = join(carpeta, a.nombre);
    if (!existsSync(ruta)) {
      archivos.push({ nombre: a.nombre, existe: false, sha256: false, sha512: false });
      continue;
    }
    const h = await huellasArchivo(ruta);
    archivos.push({ nombre: a.nombre, existe: true, bytes: h.bytes, sha256: h.sha256 === a.sha256, sha512: h.sha512 === a.sha512 });
  }
  const correcto =
    firma.firmaValida && firma.cadenaValida !== false && firma.vigente && archivos.every((a) => a.existe && a.sha256 && a.sha512);
  return { correcto, respaldo: manifiesto.respaldo, firma, archivos, manifiesto };
}

function ejecutar(cmd, args, env) {
  return new Promise((ok, mal) => {
    let err = '';
    const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
    p.stderr.on('data', (d) => (err += d));
    p.on('error', mal);
    p.on('close', (c) => (c === 0 ? ok() : mal(new Error(`${cmd} terminó con código ${c}: ${err.trim().slice(0, 600)}`))));
  });
}

/** "tickets=postgres:/run/secrets/postgres-tickets,..." → { tickets: { usuario, password } } */
function credenciales(texto = process.env.RESTAURACION_CREDENCIALES ?? '') {
  const r = {};
  for (const s of texto.split(',').map((x) => x.trim()).filter(Boolean)) {
    const m = /^([\w-]+)=([^:]+):(.+)$/.exec(s);
    if (!m) throw new Error(`RESTAURACION_CREDENCIALES: entrada inválida "${s}".`);
    r[m[1]] = { usuario: m[2], password: readFileSync(m[3], 'utf8').trim() };
  }
  return r;
}

const ident = (s) => `"${s.replace(/"/g, '')}"`;

async function probar(carpeta, opciones = {}) {
  const cfg = opciones.cfg ?? cargar();
  const inicio = Date.now();
  const v = await verificar(carpeta, cfg.ca);
  if (!v.correcto) {
    const e = new Error('El respaldo no superó la verificación de firma o de huellas: no se restaura.');
    e.verificacion = v;
    throw e;
  }
  const maestra = claveMaestra(...cfg.clave());
  const cred = opciones.credenciales ?? credenciales();
  const filtro = opciones.bases ?? null;
  const temporal = mkdtempSync(join(tmpdir(), 'danyris-restauracion-'));
  const resultados = [];
  let huellasAdjuntos = null;
  try {
    for (const a of v.manifiesto.archivos.filter((x) => x.base)) {
      if (filtro && !filtro.includes(a.alias)) continue;
      const b = cfg.bases.find((x) => x.alias === a.alias);
      const c = cred[a.alias];
      if (!b || !c) throw new Error(`Falta la configuración o las credenciales de restauración de "${a.alias}".`);
      const t0 = Date.now();
      const volcado = join(temporal, a.nombreLogico);
      const original = await descifrar(join(carpeta, a.nombre), createWriteStream(volcado), maestra, a.nombreLogico, v.manifiesto.cifrado.iteraciones);
      if (original.sha512 !== a.original.sha512) throw new Error(`${a.nombre}: el contenido descifrado no coincide con el SHA-512 del manifiesto.`);
      const destinoBd = `${a.base}_restauracion`;
      const admin = new Client({ host: b.host, port: b.puerto, user: c.usuario, password: c.password, database: 'postgres', ssl: tlsPg(b.host) });
      await admin.connect();
      try {
        await admin.query(`DROP DATABASE IF EXISTS ${ident(destinoBd)} WITH (FORCE)`);
        await admin.query(`CREATE DATABASE ${ident(destinoBd)}`);
      } finally {
        await admin.end();
      }
      await ejecutar(
        'pg_restore',
        ['--no-owner', '--no-privileges', '--exit-on-error', '-h', b.host, '-p', String(b.puerto), '-U', c.usuario, '-d', destinoBd, volcado],
        { PGPASSWORD: c.password },
      );
      const bd = new Client({ host: b.host, port: b.puerto, user: c.usuario, password: c.password, database: destinoBd, ssl: tlsPg(b.host) });
      await bd.connect();
      let conteos;
      try {
        conteos = Object.fromEntries((await bd.query(SQL_CONTEOS)).rows.map((r) => [r.tabla, Number(r.filas)]));
        if (a.alias === 'tickets') {
          const r = await bd.query('SELECT nombre, sha512 FROM adjunto_huella').catch(() => ({ rows: [] }));
          huellasAdjuntos = new Map(r.rows.map((x) => [x.nombre, x.sha512]));
        }
      } finally {
        await bd.end();
      }
      const esperados = v.manifiesto.conteos[a.alias] ?? {};
      const diferencias = Object.keys({ ...esperados, ...conteos }).filter((t) => esperados[t] !== conteos[t]);
      if (!opciones.conservar) {
        const limpiar = new Client({ host: b.host, port: b.puerto, user: c.usuario, password: c.password, database: 'postgres', ssl: tlsPg(b.host) });
        await limpiar.connect();
        await limpiar.query(`DROP DATABASE IF EXISTS ${ident(destinoBd)} WITH (FORCE)`).finally(() => limpiar.end());
      }
      rmSync(volcado, { force: true });
      resultados.push({
        alias: a.alias,
        base: a.base,
        restauradaEn: destinoBd,
        tablas: Object.keys(conteos).length,
        filas: Object.values(conteos).reduce((s, n) => s + n, 0),
        conteosCoinciden: diferencias.length === 0,
        diferencias: diferencias.map((t) => ({ tabla: t, esperado: esperados[t] ?? null, restaurado: conteos[t] ?? null })),
        segundos: Math.round((Date.now() - t0) / 100) / 10,
        conservada: Boolean(opciones.conservar),
      });
    }

    const adj = v.manifiesto.archivos.find((x) => x.nombreLogico === 'adjuntos.tar');
    let adjuntos = null;
    if (adj && (!filtro || filtro.includes('adjuntos'))) {
      const tar = join(temporal, 'adjuntos.tar');
      const original = await descifrar(join(carpeta, adj.nombre), createWriteStream(tar), maestra, adj.nombreLogico, v.manifiesto.cifrado.iteraciones);
      if (original.sha512 !== adj.original.sha512) throw new Error('adjuntos.tar: el contenido descifrado no coincide con el manifiesto.');
      const dir = join(temporal, 'adjuntos');
      mkdirSync(dir);
      await ejecutar('tar', ['-C', dir, '-xf', tar]);
      const nombres = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile());
      let verificados = 0;
      const alterados = [];
      for (const e of nombres) {
        const esperado = huellasAdjuntos?.get(e.name);
        if (!esperado) continue;
        const h = createHash('sha512').update(readFileSync(join(e.parentPath ?? e.path, e.name))).digest('hex');
        if (h === esperado) verificados += 1;
        else alterados.push(e.name);
      }
      adjuntos = { archivos: nombres.length, esperados: adj.archivosIncluidos, coinciden: nombres.length === adj.archivosIncluidos, sha512Verificados: verificados, alterados };
    }

    const correcto = resultados.every((r) => r.conteosCoinciden) && (!adjuntos || (adjuntos.coinciden && adjuntos.alterados.length === 0));
    const acta = { respaldo: v.respaldo, fecha: new Date().toISOString(), correcto, segundos: Math.round((Date.now() - inicio) / 100) / 10, firma: v.firma, archivos: v.archivos, bases: resultados, adjuntos };
    escribirActa(cfg.destino, acta);
    return acta;
  } finally {
    rmSync(temporal, { recursive: true, force: true });
  }
}

function escribirActa(destino, a) {
  const dir = join(destino, 'actas');
  mkdirSync(dir, { recursive: true });
  const s = (b) => (b ? 'Sí' : 'No');
  const md = [
    `# Acta de prueba de restauración — respaldo ${a.respaldo}`,
    '',
    `- Fecha de la prueba: ${a.fecha}`,
    `- Resultado: **${a.correcto ? 'CORRECTO' : 'CON OBSERVACIONES'}** · tiempo total ${a.segundos} s (RTO objetivo: 4 h)`,
    `- Firma del manifiesto (ECDSA P-384/SHA-384) válida: ${s(a.firma.firmaValida)} · certificado emitido por la CA del laboratorio: ${s(a.firma.cadenaValida)} · vigente: ${s(a.firma.vigente)}`,
    `- Firmante: ${a.firma.sujeto} (SHA-256 ${a.firma.huellaSha256})`,
    '',
    '| Archivo | SHA-256 | SHA-512 |',
    '|---|---|---|',
    ...a.archivos.map((x) => `| ${x.nombre} | ${x.sha256 ? 'coincide' : 'NO coincide'} | ${x.sha512 ? 'coincide' : 'NO coincide'} |`),
    '',
    '| Base | Restaurada en | Tablas | Filas | Conteos iguales al respaldo | Tiempo |',
    '|---|---|---|---|---|---|',
    ...a.bases.map((b) => `| ${b.base} | ${b.restauradaEn}${b.conservada ? '' : ' (eliminada al terminar)'} | ${b.tablas} | ${b.filas} | ${s(b.conteosCoinciden)} | ${b.segundos} s |`),
    ...(a.adjuntos
      ? ['', `Adjuntos: ${a.adjuntos.archivos} de ${a.adjuntos.esperados} archivos restaurados; SHA-512 coincidente con la base restaurada: ${a.adjuntos.sha512Verificados}; alterados: ${a.adjuntos.alterados.length}.`]
      : []),
    '',
    'Ejecutó: ______________________ (DBA)        Validó: ______________________ (RSI)',
    '',
  ].join('\n');
  const archivo = join(dir, `${a.respaldo}-prueba-${a.fecha.replace(/[-:]/g, '').slice(0, 15)}.md`);
  writeFileSync(archivo, md);
  a.actaArchivo = archivo;
}

if (require.main === module) {
  const [accion = 'verificar', ...resto] = process.argv.slice(2);
  const cfg = cargar();
  const posicionales = resto.filter((x, i) => !x.startsWith('--') && resto[i - 1] !== '--base');
  const carpeta = posicionales[0] && !resto.includes('--ultimo') ? posicionales[0] : ultimo(cfg.destino);
  const iBase = resto.indexOf('--base');
  const bases = iBase >= 0 ? resto[iBase + 1].split(',') : null;
  const tarea =
    accion === 'probar'
      ? probar(carpeta, { cfg, bases, conservar: resto.includes('--conservar') })
      : verificar(carpeta, cfg.ca).then(({ manifiesto, ...r }) => ({ ...r, archivosEnManifiesto: manifiesto.archivos.length }));
  tarea.then(
    (r) => {
      console.log(JSON.stringify(r, null, 2));
      process.exit(r.correcto ? 0 : 2);
    },
    (e) => {
      console.error(`ERROR (${basename(carpeta)}): ${e.message}`);
      if (e.verificacion) console.error(JSON.stringify({ firma: e.verificacion.firma, archivos: e.verificacion.archivos }, null, 2));
      process.exit(1);
    },
  );
}

module.exports = { verificar, probar, ultimo, credenciales };
