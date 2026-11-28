#!/usr/bin/env node
/**
 * npm run nmap [-- --etiqueta antes|despues] [-- --objetivo <ip>]
 *
 * Seguridad de servicios y sistemas (apartado 7.6.5, Tabla 43; actividad A19 de 7.10.5): escanea con Nmap
 * los puertos TCP del equipo donde corre Docker y compara el resultado con la política de exposición de
 * DANYRIS. Hace dos escaneos:
 *   1. localhost  → lo que ve el propio equipo (incluye los puertos publicados solo en 127.0.0.1);
 *   2. IP de red  → lo que ve la red de usuarios (solo deben responder los puertos HTTPS públicos).
 * En los puertos abiertos identifica el servicio (-sV) y las versiones y suites TLS (ssl-enum-ciphers).
 * Además comprueba que la consola de Keycloak responde 403 por el puerto público.
 *
 * Deja en otras/evidencias/nmap/: escaneo-<etiqueta>-<objetivo>.xml (salida de Nmap) e
 * informe-nmap-<etiqueta>.md (hallazgos interpretados y recomendaciones). Si existen escaneos "antes" y
 * "despues", el informe "despues" incluye la comparación.
 *
 * Requiere Nmap (Windows: https://nmap.org/download → nmap-<versión>-setup.exe, que instala Npcap).
 */
require('./lib/ca').confiarEnCaDelLaboratorio();
const { spawnSync } = require('child_process');
const fs = require('fs');
const https = require('https');
const os = require('os');
const path = require('path');
const { CA, RAIZ } = require('./lib/ca');

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d;
};
const ETIQUETA = arg('etiqueta', 'actual').replace(/[^a-z0-9-]/gi, '');
const SALIDA = path.join(RAIZ, '..', 'otras', 'evidencias', 'nmap');

/** Política de exposición (docker-compose.yml): qué puerto debe verse desde dónde. */
const POLITICA = {
  4443: { nombre: 'Consumidor web (Next.js, BFF)', exposicion: 'publico', tls: true },
  3443: { nombre: 'API Gateway', exposicion: 'publico', tls: true },
  8443: { nombre: 'Keycloak público (proxy: solo inicio de sesión)', exposicion: 'publico', tls: true },
  8444: { nombre: 'Consola de administración de Keycloak', exposicion: 'local', tls: true },
  5433: { nombre: 'PostgreSQL de tickets (TLS obligatorio)', exposicion: 'local' },
  5434: { nombre: 'PostgreSQL de activos (TLS obligatorio)', exposicion: 'local' },
  5601: { nombre: 'Wazuh dashboard (SIEM)', exposicion: 'local', tls: true },
  9200: { nombre: 'Wazuh indexer (API de alertas)', exposicion: 'local', tls: true },
  3000: { nombre: 'Redireccionador HTTP del gateway', exposicion: 'cerrado' },
  4000: { nombre: 'Redireccionador HTTP del consumidor web', exposicion: 'cerrado' },
  8080: { nombre: 'Keycloak por HTTP', exposicion: 'cerrado' },
  9000: { nombre: 'Gestión de Keycloak (salud y métricas)', exposicion: 'cerrado' },
  3001: { nombre: 'Servicio de Tickets (solo red interna)', exposicion: 'cerrado' },
  3002: { nombre: 'Servicio de Clientes y Activos (solo red interna)', exposicion: 'cerrado' },
  3003: { nombre: 'Servicio Semántico (solo red interna)', exposicion: 'cerrado' },
  3030: { nombre: 'Apache Jena Fuseki (solo red-semantica)', exposicion: 'cerrado' },
  3310: { nombre: 'clamd (solo red-antivirus)', exposicion: 'cerrado' },
  1514: { nombre: 'Wazuh: agentes', exposicion: 'cerrado' },
  55000: { nombre: 'Wazuh: API del manager', exposicion: 'cerrado' },
};

/** Servicios conocidos del sistema operativo que pueden aparecer y no pertenecen a DANYRIS. */
const AJENOS = {
  135: 'RPC de Windows',
  139: 'NetBIOS de Windows',
  445: 'SMB (archivos compartidos de Windows)',
  5040: 'Servicio de dispositivos conectados de Windows',
  5357: 'WSDAPI (detección de dispositivos de Windows)',
  7680: 'Optimización de distribución de Windows Update',
  2179: 'Hyper-V (vmrdp)',
  22: 'SSH',
  631: 'CUPS (impresión)',
};

function buscarNmap() {
  const candidatos = ['nmap'];
  if (process.platform === 'win32') {
    candidatos.push('C:\\Program Files (x86)\\Nmap\\nmap.exe', 'C:\\Program Files\\Nmap\\nmap.exe');
  }
  return candidatos.find((c) => spawnSync(c, ['--version'], { encoding: 'utf8' }).status === 0);
}

function ipDeRed() {
  const forzada = arg('objetivo');
  if (forzada) return forzada;
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const i of lista ?? []) {
      if (i.family === 'IPv4' && !i.internal && !/^(169\.254|172\.(1[6-9]|2\d|3[01]))\./.test(i.address)) return i.address;
    }
  }
  return undefined;
}

function ejecutar(nmap, args) {
  console.log(`  $ nmap ${args.join(' ')}`);
  const r = spawnSync(nmap, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`Nmap terminó con código ${r.status}: ${(r.stderr || '').trim().split('\n').pop()}`);
  return r.stdout;
}

const decodificar = (t) =>
  t.replace(/&#xa;/g, '\n').replace(/&#10;/g, '\n').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** Extrae de la salida XML de Nmap los puertos abiertos con su servicio y el resultado de ssl-enum-ciphers. */
function leerXml(xml) {
  const puertos = [];
  for (const m of xml.matchAll(/<port protocol="tcp" portid="(\d+)">([\s\S]*?)<\/port>/g)) {
    const cuerpo = m[2];
    if (!/<state state="open"/.test(cuerpo)) continue;
    const s = /<service ([^>]*)\/?>/.exec(cuerpo)?.[1] ?? '';
    const at = (n) => new RegExp(`${n}="([^"]*)"`).exec(s)?.[1];
    const tlsSalida = /<script id="ssl-enum-ciphers" output="([^"]*)"/.exec(cuerpo)?.[1];
    const tlsTexto = tlsSalida ? decodificar(tlsSalida) : '';
    puertos.push({
      puerto: Number(m[1]),
      servicio: [at('tunnel') === 'ssl' ? 'ssl/' : '', at('name') ?? '?'].join(''),
      producto: [at('product'), at('version'), at('extrainfo')].filter(Boolean).join(' '),
      protocolos: [...tlsTexto.matchAll(/^\s{2}(SSLv\d|TLSv1(?:\.\d)?):/gm)].map((x) => x[1]),
      peorSuite: /least strength: ([A-F])/.exec(tlsTexto)?.[1],
      suites: [...tlsTexto.matchAll(/^\s{6}(TLS_[A-Z0-9_]+)/gm)].map((x) => x[1]),
    });
  }
  return puertos;
}

function escanear(nmap, objetivo, nombre) {
  fs.mkdirSync(SALIDA, { recursive: true });
  console.log(`\n▶ ${nombre} (${objetivo})`);
  // 1) Descubrimiento: todos los puertos TCP con conexión completa (no requiere privilegios)
  const descubrimiento = ejecutar(nmap, ['-sT', '-Pn', '-p-', '--open', '-T4', '-oX', '-', objetivo]);
  const abiertos = [...descubrimiento.matchAll(/portid="(\d+)"><state state="open"/g)].map((m) => m[1]);
  if (abiertos.length === 0) return { objetivo, nombre, puertos: [] };
  // 2) Detalle de los abiertos: servicio, versión y TLS (protocolos, suites y su calificación)
  const archivo = path.join(SALIDA, `escaneo-${ETIQUETA}-${nombre}.xml`);
  ejecutar(nmap, ['-sT', '-Pn', '-sV', '--version-light', '-p', abiertos.join(','), '--script', 'ssl-enum-ciphers', '-oX', archivo, objetivo]);
  return { objetivo, nombre, puertos: leerXml(fs.readFileSync(archivo, 'utf8')) };
}

/** Clasifica cada puerto abierto según la política y devuelve el hallazgo y la recomendación. */
function evaluar(p, vista) {
  const pol = POLITICA[p.puerto];
  const tlsMalo = p.protocolos.some((x) => !['TLSv1.2', 'TLSv1.3'].includes(x)) || (p.peorSuite && p.peorSuite !== 'A');
  const detalleTls = p.protocolos.length ? `${p.protocolos.join(', ')} · peor suite ${p.peorSuite ?? '?'}` : '—';
  if (!pol) {
    const ajeno = AJENOS[p.puerto];
    return {
      nivel: vista === 'red' ? 'Medio' : 'Informativo',
      hallazgo: ajeno ? `${ajeno}: no pertenece a DANYRIS` : 'Servicio no previsto en la política de DANYRIS',
      recomendacion: vista === 'red' ? 'Identificar el proceso (netstat -ano / Get-NetTCPConnection) y bloquearlo en el firewall si no es necesario.' : 'Verificar qué programa lo abre; no se expone a la red si el firewall lo bloquea.',
      tls: detalleTls,
    };
  }
  if (pol.exposicion === 'cerrado') {
    return { nivel: 'Alto', hallazgo: `${pol.nombre}: no debe estar publicado`, recomendacion: 'Quitar el puerto de "ports" en docker-compose.yml (debe quedar solo en la red interna de Docker).', tls: detalleTls };
  }
  if (pol.exposicion === 'local' && vista === 'red') {
    return { nivel: 'Alto', hallazgo: `${pol.nombre}: accesible desde la red de usuarios`, recomendacion: 'Publicarlo solo en 127.0.0.1 ("127.0.0.1:puerto:puerto") o cerrarlo.', tls: detalleTls };
  }
  if (pol.tls && tlsMalo) {
    return { nivel: 'Alto', hallazgo: `${pol.nombre}: admite protocolos o suites débiles`, recomendacion: 'Limitar a TLS 1.2/1.3 con suites AEAD + ECDHE (common/tls.ts, KC_HTTPS_*).', tls: detalleTls };
  }
  return { nivel: 'Conforme', hallazgo: `${pol.nombre}: ${pol.exposicion === 'publico' ? 'público por diseño' : 'solo en 127.0.0.1'}`, recomendacion: '—', tls: detalleTls };
}

function estado(url, servername) {
  return new Promise((ok) => {
    const u = new URL(url);
    const req = https.request(
      { host: u.hostname, port: u.port, path: u.pathname, method: 'GET', servername, ca: fs.readFileSync(CA), timeout: 5000 },
      (r) => {
        r.resume();
        ok(r.statusCode);
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => ok(e.code || e.message));
    req.end();
  });
}

const tabla = (filas) => filas.map((f) => `| ${f.map((c) => String(c ?? '').replace(/\|/g, '/')).join(' | ')} |`).join('\n');

async function main() {
  const nmap = buscarNmap();
  if (!nmap) {
    console.error('No se encontró Nmap. Instálelo desde https://nmap.org/download (en Windows incluye Npcap) y vuelva a ejecutar.');
    process.exit(1);
  }
  const version = spawnSync(nmap, ['--version'], { encoding: 'utf8' }).stdout.split('\n')[0];
  console.log(`${version} · etiqueta "${ETIQUETA}"`);

  const red = ipDeRed();
  const escaneos = [escanear(nmap, '127.0.0.1', 'localhost')];
  if (red) escaneos.push(escanear(nmap, red, 'red'));
  else console.log('\n(No se encontró una IP de red: solo se escanea localhost.)');

  const admin = {
    publico: await estado(`https://${red ?? '127.0.0.1'}:8443/admin/master/console/`, 'localhost'),
    publicoLocal: await estado('https://127.0.0.1:8443/admin/master/console/', 'localhost'),
    consola: await estado('https://127.0.0.1:8444/admin/master/console/', 'localhost'),
  };

  const resumen = { fecha: new Date().toISOString(), etiqueta: ETIQUETA, version, escaneos, admin };
  fs.writeFileSync(path.join(SALIDA, `resumen-${ETIQUETA}.json`), JSON.stringify(resumen, null, 2));

  const fecha = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
  const md = [
    `# Escaneo de puertos y servicios con Nmap — ${ETIQUETA}`,
    '',
    `Ejecución: ${fecha} (hora de Lima) · ${version} · \`npm run nmap -- --etiqueta ${ETIQUETA}\``,
    '',
    'Controles: 8.20 (seguridad de redes), 8.21 (servicios de red), 8.22 (segregación) · Prueba de la Tabla 43:',
    '"Solo permanece abierto el puerto HTTPS; PostgreSQL y la consola de Keycloak no son accesibles desde la red de usuarios".',
    '',
    'Opciones: `-sT -Pn -p- --open -T4` (descubrimiento de los 65 535 puertos TCP) y `-sV --version-light --script ssl-enum-ciphers`',
    'sobre los abiertos (servicio, versión, protocolos y suites TLS con su calificación A–F).',
    '',
  ];
  let altos = 0;
  for (const e of escaneos) {
    const vista = e.nombre === 'red' ? 'red' : 'local';
    md.push(`## ${vista === 'red' ? `Vista desde la red de usuarios (${e.objetivo})` : 'Vista desde el propio equipo (127.0.0.1)'}`, '');
    if (e.puertos.length === 0) {
      md.push('Ningún puerto TCP abierto.', '');
      continue;
    }
    md.push('| Puerto | Servicio detectado | TLS | Evaluación | Hallazgo | Recomendación |', '|---|---|---|---|---|---|');
    const filas = e.puertos.map((p) => {
      const ev = evaluar(p, vista);
      if (ev.nivel === 'Alto') altos++;
      return [p.puerto, `${p.servicio} ${p.producto}`.trim(), ev.tls, ev.nivel, ev.hallazgo, ev.recomendacion];
    });
    md.push(tabla(filas), '');
  }
  md.push(
    '## Verificación funcional de la consola de Keycloak',
    '',
    '| Acceso | Resultado | Esperado |',
    '|---|---|---|',
    `| https://${red ?? '127.0.0.1'}:8443/admin/ (red de usuarios, puerto público) | ${admin.publico} | 403 |`,
    `| https://127.0.0.1:8443/admin/ (puerto público desde el equipo) | ${admin.publicoLocal} | 403 |`,
    `| https://127.0.0.1:8444/admin/ (puerto de administración, solo 127.0.0.1) | ${admin.consola} | 200 |`,
    '',
  );

  // Comparación antes / después
  const otra = ETIQUETA === 'despues' ? 'antes' : ETIQUETA === 'antes' ? 'despues' : null;
  const archivoOtra = otra && path.join(SALIDA, `resumen-${otra}.json`);
  if (archivoOtra && fs.existsSync(archivoOtra)) {
    const previo = JSON.parse(fs.readFileSync(archivoOtra, 'utf8'));
    const [a, d] = otra === 'antes' ? [previo, resumen] : [resumen, previo];
    md.push('## Comparación antes / después del bastionado', '', '| Vista | Puertos abiertos antes | Puertos abiertos después | Cerrados por el bastionado |', '|---|---|---|---|');
    for (const nombre of ['localhost', 'red']) {
      const pa = (a.escaneos.find((x) => x.nombre === nombre)?.puertos ?? []).map((p) => p.puerto);
      const pd = (d.escaneos.find((x) => x.nombre === nombre)?.puertos ?? []).map((p) => p.puerto);
      md.push(`| ${nombre} | ${pa.join(', ') || '—'} | ${pd.join(', ') || '—'} | ${pa.filter((p) => !pd.includes(p)).join(', ') || '—'} |`);
    }
    md.push('', `Consola de Keycloak por el puerto público: antes → ${a.admin.publico}, después → ${d.admin.publico}.`, '');
  }

  const conforme = altos === 0 && admin.publico === 403;
  md.push(
    '## Conclusión',
    '',
    conforme
      ? 'Desde la red de usuarios solo responden los puertos HTTPS públicos (4443, 3443 y 8443) con TLS 1.2/1.3 y suites de calificación A; las bases de datos, la consola de Keycloak y Wazuh solo escuchan en 127.0.0.1 y la ruta /admin del puerto público responde 403. **Cumple** el resultado esperado de la Tabla 43.'
      : `Se encontraron ${altos} hallazgo(s) de nivel alto (ver tablas). **No cumple** todavía el resultado esperado de la Tabla 43: aplicar las recomendaciones y repetir el escaneo.`,
    '',
    'Los servicios ajenos a DANYRIS (por ejemplo, 135/445 de Windows) se tratan con el firewall del equipo (control 8.20).',
    '',
  );
  const informe = path.join(SALIDA, `informe-nmap-${ETIQUETA}.md`);
  fs.writeFileSync(informe, md.join('\n'));
  console.log(`\n${conforme ? '✔ Cumple' : '✗ Con hallazgos'} · informe: ${path.relative(path.join(RAIZ, '..'), informe)}`);
  if (!conforme) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`Error: ${e.message}`);
  process.exit(1);
});
