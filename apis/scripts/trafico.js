#!/usr/bin/env node
/**
 * npm run wireshark [-- --segundos 45] [-- --interfaz <n>] [-- --interno] [-- --guardar-claves]
 *
 * Protección de las comunicaciones (control 8.21, Tabla 43: "el contenido viaja cifrado y no se observan
 * credenciales en texto claro"). Captura con tshark (la versión de consola de Wireshark) el tráfico entre el
 * cliente y el consumidor web (4443), el gateway (3443) y Keycloak (8443) mientras se inicia sesión con
 * contraseña + TOTP y se consulta la API, y analiza la captura:
 *   - versión de TLS y suite negociadas en cada conexión (ServerHello) y nombre del servidor (SNI);
 *   - paquetes HTTP en claro (deben ser 0);
 *   - búsqueda de la contraseña, del token y de la cabecera Authorization en los bytes capturados (0);
 *   - descifrado de la misma captura con las claves de sesión TLS (SSLKEYLOGFILE) del cliente: solo con
 *     esas claves, que nunca salen del equipo, aparecen las solicitudes HTTP y el token.
 * Con --interno captura además, dentro de la red de Docker, el tráfico del servicio de tickets con
 * PostgreSQL (5432), Keycloak (8443), el servicio de activos (3002) y clamd (3310).
 *
 * Deja en otras/evidencias/wireshark/: captura-cliente.pcapng (y captura-interna.pcapng) para abrirlas en
 * Wireshark, e informe-trafico.md. Con --guardar-claves también guarda claves-tls.log para descifrarla en
 * Wireshark (Preferencias → Protocols → TLS → (Pre)-Master-Secret log filename); son claves de una sesión
 * de laboratorio que vence en 5 minutos.
 *
 * Requiere Wireshark (Windows: instalador de wireshark.org, que incluye tshark y Npcap con soporte de
 * captura en loopback).
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
};
const bandera = (n) => process.argv.includes(`--${n}`);

// ── Modo generador: tráfico real con las claves de sesión registradas (se ejecuta como proceso hijo) ──
if (bandera('generar')) {
  generar().catch((e) => {
    console.error(`Generador: ${e.message}`);
    process.exit(1);
  });
  return;
}

require('./lib/ca').confiarEnCaDelLaboratorio();
const { RAIZ } = require('./lib/ca');
const kc = require('./lib/keycloak');

const SALIDA = path.join(RAIZ, '..', 'otras', 'evidencias', 'wireshark');
const PUERTOS = { 4443: 'Consumidor web', 3443: 'API Gateway', 8443: 'Keycloak (público)' };
const FILTRO = Object.keys(PUERTOS).map((p) => `tcp port ${p}`).join(' or ');
const SUITES = {
  '0x1301': 'TLS_AES_128_GCM_SHA256',
  '0x1302': 'TLS_AES_256_GCM_SHA384',
  '0x1303': 'TLS_CHACHA20_POLY1305_SHA256',
  '0xc02b': 'ECDHE-ECDSA-AES128-GCM-SHA256',
  '0xc02c': 'ECDHE-ECDSA-AES256-GCM-SHA384',
  '0xcca9': 'ECDHE-ECDSA-CHACHA20-POLY1305',
  '0xc02f': 'ECDHE-RSA-AES128-GCM-SHA256',
  '0xc030': 'ECDHE-RSA-AES256-GCM-SHA384',
};
const VERSIONES = { '0x0304': 'TLS 1.3', '0x0303': 'TLS 1.2', '0x0302': 'TLS 1.1', '0x0301': 'TLS 1.0' };
const hex4 = (v) => (v ? `0x${Number(v).toString(16).padStart(4, '0')}` : v);

async function generar() {
  const kcGen = require('./lib/keycloak');
  const gateway = (process.env.GATEWAY_URL || 'https://localhost:3443').replace(/\/+$/, '');
  const front = (process.env.FRONT_URL || 'https://localhost:4443').replace(/\/+$/, '');
  await kcGen.conClienteDePruebas(async (cliente) => {
    // 1) Inicio de sesión en Keycloak con contraseña + TOTP (la contraseña viaja dentro de TLS)
    const t = await kcGen.token(cliente, 'caja@andina.test');
    if (t.status !== 200) throw new Error(`Keycloak respondió ${t.status} al iniciar sesión.`);
    const auth = { Authorization: `Bearer ${t.cuerpo.access_token}` };
    // 2) Consultas a la API con el token
    for (const ruta of ['/api/v1/tickets?limit=5', '/api/v1/notificaciones', '/api/v1/auth/sesion']) {
      await (await fetch(`${gateway}${ruta}`, { headers: auth })).arrayBuffer();
    }
    // 3) Página de inicio de sesión del consumidor web
    await (await fetch(`${front}/login`, { redirect: 'manual' })).arrayBuffer();
  });
  console.log('  tráfico generado: inicio de sesión (contraseña + TOTP), 3 consultas a la API y la página /login');
}

function buscarTshark() {
  const candidatos = ['tshark'];
  if (process.platform === 'win32') candidatos.push('C:\\Program Files\\Wireshark\\tshark.exe', 'C:\\Program Files (x86)\\Wireshark\\tshark.exe');
  return candidatos.find((c) => spawnSync(c, ['--version'], { encoding: 'utf8' }).status === 0);
}

function interfazLoopback(tshark) {
  const forzada = arg('interfaz');
  if (forzada) return forzada;
  const lista = spawnSync(tshark, ['-D'], { encoding: 'utf8' }).stdout || '';
  const linea = lista.split('\n').find((l) => /loopback|NPF_Loopback|^\d+\.\s+lo\b/i.test(l));
  if (!linea) throw new Error(`No se encontró la interfaz de loopback en "tshark -D". Indíquela con --interfaz <número>.\n${lista}`);
  return linea.split('.')[0].trim();
}

/** Ejecuta tshark sobre un archivo y devuelve las filas de campos (separadas por "|"). */
function campos(tshark, archivo, filtro, lista, extra = []) {
  const r = spawnSync(tshark, ['-r', archivo, ...extra, '-Y', filtro, '-T', 'fields', '-E', 'separator=|', ...lista.flatMap((c) => ['-e', c])], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return (r.stdout || '').split('\n').filter(Boolean).map((l) => l.split('|'));
}
const contar = (tshark, archivo, filtro, extra) => campos(tshark, archivo, filtro, ['frame.number'], extra).length;

function capturar(tshark, args, segundos) {
  return new Promise((ok, falla) => {
    const p = spawn(tshark, [...args, '-a', `duration:${segundos}`, '-q'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    let listo = false;
    p.stderr.on('data', (d) => {
      err += d;
      if (!listo && /Capturing on/i.test(err)) {
        listo = true;
        ok({ fin: new Promise((r) => p.on('close', r)) });
      }
    });
    p.on('error', falla);
    p.on('close', (c) => !listo && falla(new Error(`tshark terminó (${c}) antes de capturar: ${err.trim()}`)));
  });
}

function generarTrafico(claves) {
  const r = spawnSync(process.execPath, [`--tls-keylog=${claves}`, __filename, '--generar'], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) throw new Error('No se pudo generar el tráfico de prueba (¿está levantado el sistema?).');
}

function analizarCliente(tshark, pcap, claves) {
  const servidores = campos(tshark, pcap, 'tls.handshake.type == 2', ['tcp.srcport', 'tls.handshake.extensions.supported_version', 'tls.handshake.version', 'tls.handshake.ciphersuite']);
  const sni = campos(tshark, pcap, 'tls.handshake.type == 1', ['tcp.dstport', 'tls.handshake.extensions_server_name']);
  const conexiones = {};
  for (const [puerto, sv, v, suite] of servidores) {
    const version = VERSIONES[hex4(sv) ?? ''] ?? VERSIONES[hex4(v)] ?? `${sv || v}`;
    const clave = `${puerto}|${version}|${SUITES[hex4(suite)] ?? hex4(suite)}`;
    conexiones[clave] = (conexiones[clave] ?? 0) + 1;
  }
  const secretos = {
    contraseña: `frame contains "${kc.CONFIG.passwordDemo}"`,
    'token (access_token)': 'frame contains "access_token"',
    'cabecera Authorization': 'frame contains "Bearer "',
    'campo password=': 'frame contains "password="',
  };
  const hallados = Object.fromEntries(Object.entries(secretos).map(([n, f]) => [n, contar(tshark, pcap, f)]));
  const descifrado = claves ? ['-o', `tls.keylog_file:${claves}`] : [];
  const solicitudes = claves ? campos(tshark, pcap, 'http.request', ['tcp.dstport', 'http.request.method', 'http.request.uri'], descifrado) : [];
  return {
    paquetes: contar(tshark, pcap, 'frame'),
    tlsRegistros: contar(tshark, pcap, 'tls.app_data'),
    httpEnClaro: contar(tshark, pcap, 'http'),
    conexiones,
    sni: [...new Set(sni.map(([p, n]) => `${n || '(sin SNI)'}:${p}`))],
    hallados,
    solicitudes,
    tokenConClaves: claves ? contar(tshark, pcap, 'http contains "access_token" or http.authorization', descifrado) : 0,
  };
}

async function capturaInterna(tshark, segundos) {
  const id = spawnSync('docker', ['compose', 'ps', '-q', 'tickets-service'], { cwd: RAIZ, encoding: 'utf8' }).stdout.trim();
  if (!id) throw new Error('El contenedor tickets-service no está en ejecución (docker compose up).');
  fs.mkdirSync(SALIDA, { recursive: true });
  const filtro = 'tcp port 5432 or tcp port 8443 or tcp port 3002 or tcp port 3310';
  console.log(`\n▶ Captura interna (red de Docker, contenedor tickets-service): ${filtro}`);
  const p = spawn('docker', ['run', '--rm', '--net', `container:${id}`, '-v', `${SALIDA}:/captura`, 'nicolaka/netshoot:v0.13',
    'tshark', '-i', 'eth0', '-f', filtro, '-a', `duration:${segundos}`, '-q', '-w', '/captura/captura-interna.pcapng'], { stdio: 'inherit' });
  await new Promise((r) => setTimeout(r, 8000));
  // Tráfico que cruza la red interna: tickets (PostgreSQL), detalle con garantía (activos) y un adjunto (clamd)
  await kc.conClienteDePruebas(async (cliente) => {
    const t = (await kc.token(cliente, 'caja@andina.test')).cuerpo.access_token;
    const gw = (process.env.GATEWAY_URL || 'https://localhost:3443').replace(/\/+$/, '');
    const auth = { Authorization: `Bearer ${t}` };
    const lista = await (await fetch(`${gw}/api/v1/tickets?limit=5`, { headers: auth })).json();
    const ticket = lista.data?.find((x) => x.status !== 'completado') ?? lista.data?.[0];
    if (ticket) {
      await (await fetch(`${gw}/api/v1/tickets/${ticket.id}`, { headers: auth })).arrayBuffer();
      const form = new FormData();
      form.append('archivos', new Blob([Buffer.from(`%PDF-1.7\n% captura interna ${Date.now()}\n`)], { type: 'application/pdf' }), 'captura-interna.pdf');
      await (await fetch(`${gw}/api/v1/tickets/${ticket.id}/adjuntos`, { method: 'POST', headers: auth, body: form })).arrayBuffer();
    }
  });
  await new Promise((r) => p.on('close', r));
  const pcap = path.join(SALIDA, 'captura-interna.pcapng');
  const porPuerto = (puerto) => ({
    tls: contar(tshark, pcap, `tcp.port == ${puerto} and tls.handshake.type == 1`),
    claro: contar(tshark, pcap, `tcp.port == ${puerto} and (http or pgsql.query)`),
    paquetes: contar(tshark, pcap, `tcp.port == ${puerto}`),
  });
  return {
    postgres: { ...porPuerto(5432), consultas: contar(tshark, pcap, 'pgsql.query'), sslRequest: contar(tshark, pcap, 'pgsql.request_code == 80877103') },
    keycloak: porPuerto(8443),
    activos: porPuerto(3002),
    clamd: { paquetes: contar(tshark, pcap, 'tcp.port == 3310'), instream: contar(tshark, pcap, 'tcp.port == 3310 and frame contains "zINSTREAM"') },
  };
}

async function main() {
  const tshark = buscarTshark();
  if (!tshark) {
    console.error('No se encontró tshark. Instale Wireshark (https://www.wireshark.org/download.html, con Npcap y la opción de captura en loopback).');
    process.exit(1);
  }
  const version = spawnSync(tshark, ['--version'], { encoding: 'utf8' }).stdout.split('\n')[0];
  const segundos = Number(arg('segundos', '45'));
  fs.mkdirSync(SALIDA, { recursive: true });
  const pcap = path.join(SALIDA, 'captura-cliente.pcapng');
  const claves = bandera('guardar-claves') ? path.join(SALIDA, 'claves-tls.log') : path.join(os.tmpdir(), `danyris-claves-tls-${process.pid}.log`);
  fs.rmSync(claves, { force: true });

  const interfaz = interfazLoopback(tshark);
  console.log(`${version}\n▶ Captura en la interfaz ${interfaz} (${FILTRO}) durante ${segundos} s`);
  const { fin } = await capturar(tshark, ['-i', interfaz, '-f', FILTRO, '-w', pcap], segundos);
  generarTrafico(claves);
  console.log('  esperando el fin de la captura…');
  await fin;

  const r = analizarCliente(tshark, pcap, fs.existsSync(claves) ? claves : null);
  if (!bandera('guardar-claves')) fs.rmSync(claves, { force: true });
  const interna = bandera('interno') ? await capturaInterna(tshark, 30) : null;

  const sinSecretos = Object.values(r.hallados).every((n) => n === 0);
  const soloTlsFuerte = Object.keys(r.conexiones).every((k) => /TLS 1\.[23]/.test(k) && /GCM|CHACHA20/.test(k));
  const ok = r.httpEnClaro === 0 && sinSecretos && soloTlsFuerte && Object.keys(r.conexiones).length > 0 && r.solicitudes.length > 0;
  const okInterno = !interna || (interna.postgres.consultas === 0 && interna.postgres.tls > 0 && interna.keycloak.claro === 0 && interna.activos.claro === 0);

  const fecha = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
  const md = [
    '# Protección de las comunicaciones — captura y análisis con Wireshark (tshark)',
    '',
    `Ejecución: ${fecha} (hora de Lima) · ${version} · \`npm run wireshark${bandera('interno') ? ' -- --interno' : ''}\``,
    '',
    'Control 8.21 (seguridad de los servicios de red) y 8.24 (criptografía) · Prueba de la Tabla 43: "El contenido viaja cifrado y no se observan credenciales en texto claro".',
    '',
    `Escenario: durante la captura (interfaz de loopback, filtro \`${FILTRO}\`) se inicia sesión en Keycloak con la contraseña y el código TOTP de una cuenta de prueba, se consultan tres recursos de la API con el token obtenido y se abre la página de inicio de sesión del consumidor web.`,
    '',
    '## 1. Conexiones TLS negociadas (ServerHello)',
    '',
    '| Servicio | Puerto | Versión | Suite | Conexiones |',
    '|---|---|---|---|---|',
    ...Object.entries(r.conexiones).map(([k, n]) => {
      const [p, v, s] = k.split('|');
      return `| ${PUERTOS[p] ?? '?'} | ${p} | ${v} | ${s} | ${n} |`;
    }),
    '',
    `Nombres de servidor (SNI): ${r.sni.join(', ') || '—'}.`,
    '',
    '## 2. Búsqueda de contenido en claro en la captura (sin claves)',
    '',
    '| Comprobación | Filtro de Wireshark | Coincidencias | Esperado |',
    '|---|---|---|---|',
    `| Paquetes capturados | \`frame\` | ${r.paquetes} | > 0 |`,
    `| Registros TLS de datos de aplicación | \`tls.app_data\` | ${r.tlsRegistros} | > 0 |`,
    `| Mensajes HTTP en claro | \`http\` | ${r.httpEnClaro} | 0 |`,
    ...Object.entries(r.hallados).map(([n, c]) => `| ${n} | \`${n === 'contraseña' ? 'frame contains "<contraseña de prueba>"' : n === 'token (access_token)' ? 'frame contains "access_token"' : n === 'cabecera Authorization' ? 'frame contains "Bearer "' : 'frame contains "password="'}\` | ${c} | 0 |`),
    '',
    '## 3. La misma captura descifrada con las claves de sesión del cliente',
    '',
    'Las claves de sesión TLS solo existen en la memoria del cliente (aquí se exportaron con `node --tls-keylog`, equivalente a SSLKEYLOGFILE). Con ellas Wireshark reconstruye el contenido, lo que demuestra que lo capturado en el apartado 2 era tráfico real cifrado y no una ausencia de tráfico:',
    '',
    '| Puerto | Método | Recurso |',
    '|---|---|---|',
    ...r.solicitudes.slice(0, 12).map(([p, m, u]) => `| ${p} | ${m} | ${u.replace(/\|/g, '/')} |`),
    '',
    `Solicitudes HTTP descifradas: ${r.solicitudes.length}. Mensajes con el token o la cabecera Authorization visibles solo con las claves: ${r.tokenConClaves}.`,
    '',
  ];
  if (interna) {
    md.push(
      '## 4. Tráfico interno de Docker (servicio de tickets)',
      '',
      '| Conexión | Paquetes | Handshakes TLS (ClientHello) | Contenido en claro | Observación |',
      '|---|---|---|---|---|',
      `| PostgreSQL (5432) | ${interna.postgres.paquetes} | ${interna.postgres.tls} | ${interna.postgres.consultas} consultas SQL visibles | SSLRequest de PostgreSQL: ${interna.postgres.sslRequest}; luego TLS 1.3 (verify-full) |`,
      `| Keycloak (8443) | ${interna.keycloak.paquetes} | ${interna.keycloak.tls} | ${interna.keycloak.claro} | API de administración y JWKS por HTTPS |`,
      `| Servicio de activos (3002) | ${interna.activos.paquetes} | ${interna.activos.tls} | ${interna.activos.claro} | Consulta de garantía por HTTPS |`,
      `| clamd (3310) | ${interna.clamd.paquetes} | — | ${interna.clamd.instream} flujos INSTREAM | clamd no admite TLS: el archivo viaja en claro solo por "red-antivirus", el puente aislado entre tickets y clamd (riesgo residual aceptado) |`,
      '',
    );
  }
  md.push(
    '## Conclusión',
    '',
    ok && okInterno
      ? 'Todo el tráfico capturado hacia el consumidor web, el gateway y Keycloak usa TLS 1.3/1.2 con suites AEAD; no hay mensajes HTTP en claro y ni la contraseña, ni el token, ni la cabecera Authorization aparecen en los bytes capturados. **Cumple** el resultado esperado de la Tabla 43.'
      : '**No cumple**: revise las tablas (conexiones sin TLS fuerte, HTTP en claro o credenciales visibles).',
    '',
    'Para la captura de pantalla en Wireshark: abrir `captura-cliente.pcapng`, aplicar el filtro `tls.handshake.type == 2` (versión y suite) y luego `http` (vacío) o `frame contains "access_token"` (vacío).',
    '',
  );
  const informe = path.join(SALIDA, 'informe-trafico.md');
  fs.writeFileSync(informe, md.join('\n'));
  console.log(`\n${ok && okInterno ? '✔ Cumple' : '✗ No cumple'} · informe: ${path.relative(path.join(RAIZ, '..'), informe)} · captura: ${path.relative(path.join(RAIZ, '..'), pcap)}`);
  if (!(ok && okInterno)) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`Error: ${e.message}`);
  process.exit(1);
});
