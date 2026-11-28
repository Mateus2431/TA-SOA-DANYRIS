#!/usr/bin/env node
/**
 * npm run test:seguridad — verificación de los controles criptográficos, de secretos, respaldos y
 * vulnerabilidades (apartados 7.8.4, 7.9.4, 7.10 y 7.11 del plan) sobre el entorno levantado con
 * docker compose. Escribe otras/evidencias/pruebas-seguridad.md.
 *
 *   PS-01 TLS: solo 1.2 (AEAD + ECDHE) y 1.3 en el consumidor web, el gateway y Keycloak
 *   PS-02 Certificados: cadena de la CA del laboratorio, ECDSA P-256, nombre y vigencia ≤ 1 año
 *   PS-03 HTTP → HTTPS (308) y HSTS
 *   PS-04 PostgreSQL: rechaza conexiones sin TLS y acepta TLS con verificación completa
 *   PS-05 Keycloak: sin HTTP, realm con sslRequired=all y claves RSA ≥ 3072 bits para firmar tokens
 *   PS-06 Tokens con algoritmo "none" o HS256 (firma simétrica) se rechazan
 *   PS-07 Respaldo automático cifrado de las tres bases y los adjuntos
 *   PS-08 Firma (ECDSA P-384) y huellas SHA-256/SHA-512 del respaldo, verificadas también con OpenSSL
 *   PS-09 Un respaldo alterado no supera la verificación
 *   PS-10 Prueba de restauración en una base aislada con conteos idénticos
 *   PS-11 Adjuntos: SHA-256/SHA-512 registrados al subir y entregados en Repr-Digest al descargar
 *   PS-12 Constancia de conformidad firmada: válida con la CA y detecta alteraciones
 *   PS-13 Sin secretos en el repositorio ni en variables de entorno de los contenedores
 *   PS-14 Sin vulnerabilidades altas o críticas en las dependencias
 *   PS-15 La administración de Keycloak no es accesible por el puerto público (solo en 127.0.0.1:8444)
 *   PS-16 Un adjunto con el archivo de prueba EICAR se rechaza (antivirus) y no se guarda
 *   PS-17 El historial de auditoría no se puede borrar ni modificar, ni con la cuenta administradora
 */
require('./lib/ca').confiarEnCaDelLaboratorio();
const { spawnSync } = require('child_process');
const { createHash, X509Certificate, createPublicKey, verify } = require('crypto');
const fs = require('fs');
const path = require('path');
const tls = require('tls');
const http = require('http');
const { Client } = require('pg');
const kc = require('./lib/keycloak');
const { docxEicar } = require('./lib/eicar');
const { CA, RAIZ, secretoLocal } = require('./lib/ca');

const URLS = {
  front: process.env.FRONT_URL || 'https://localhost:4443',
  frontHttp: process.env.FRONT_HTTP_URL || 'http://localhost:4000',
  gateway: process.env.GATEWAY_URL || 'https://localhost:3443',
  gatewayHttp: process.env.GATEWAY_HTTP_URL || 'http://localhost:3000',
  keycloak: kc.CONFIG.url,
  keycloakAdmin: process.env.KEYCLOAK_ADMIN_URL || 'https://localhost:8444',
  keycloakHttp: process.env.KEYCLOAK_HTTP_URL || 'http://localhost:8080',
};
const DB = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_TICKETS_PORT || 5433),
  user: process.env.DB_USERNAME || 'danyris_tickets',
  password: process.env.DB_PASSWORD || secretoLocal('tickets-app-db'),
  database: 'tickets_db',
};
// Comandos para el servicio de respaldos (por defecto, dentro de los contenedores de docker compose)
const RESPALDOS = process.env.RESPALDOS_CMD || 'docker compose exec -T respaldos';
const RESTAURACION = process.env.RESTAURACION_CMD || 'docker compose --profile restauracion run --rm -T restauracion';
const RAIZ_REPO = path.resolve(RAIZ, '..');
const caPem = fs.readFileSync(CA, 'utf8');
const ca = new X509Certificate(caPem);

const resultados = [];
const registrar = (id, prueba, obtenido, ok, control) => {
  resultados.push({ id, prueba, obtenido, ok, control });
  console.log(`${ok ? '✔' : '✗'} ${id} ${prueba}\n    → ${obtenido}`);
};
const caso = async (id, prueba, control, fn) => {
  try {
    const [ok, obtenido] = await fn();
    registrar(id, prueba, obtenido, ok, control);
  } catch (e) {
    registrar(id, prueba, `error: ${e.message}`, false, control);
  }
};
const hostPuerto = (u) => {
  const x = new URL(u);
  return { host: x.hostname, port: Number(x.port || (x.protocol === 'https:' ? 443 : 80)) };
};
const sh = (cmd) => spawnSync(cmd, { shell: true, encoding: 'utf8', cwd: RAIZ, maxBuffer: 50 * 1024 * 1024 });

function sonda(url, opciones) {
  const { host, port } = hostPuerto(url);
  return new Promise((ok) => {
    const s = tls.connect({ host, port, servername: host, ca: caPem, ...opciones }, () => {
      const r = { ok: true, protocolo: s.getProtocol(), suite: s.getCipher().name, cert: s.getPeerX509Certificate(), autorizado: s.authorized };
      s.end();
      ok(r);
    });
    s.on('error', (e) => ok({ ok: false, error: e.code || e.message }));
    s.setTimeout(5000, () => s.destroy(new Error('timeout')));
  });
}

function httpCrudo(url) {
  return new Promise((ok) => {
    http.get(url, (r) => ok({ status: r.statusCode, location: r.headers.location })).on('error', (e) => ok({ error: e.code }));
  });
}

async function main() {
  console.log(`Consumidor web ${URLS.front} · Gateway ${URLS.gateway} · Keycloak ${URLS.keycloak} · PostgreSQL ${DB.host}:${DB.port}\n`);
  const destinos = [['consumidor web', URLS.front], ['gateway', URLS.gateway], ['Keycloak', URLS.keycloak]];

  await caso('PS-01', 'Negociar TLS 1.0/1.1, TLS 1.2 con una suite CBC sin AEAD, TLS 1.2 AEAD y TLS 1.3', '8.24 · 7.8.2', async () => {
    const partes = [];
    let ok = true;
    for (const [nombre, url] of destinos) {
      const v11 = await sonda(url, { minVersion: 'TLSv1', maxVersion: 'TLSv1.1', ciphers: 'DEFAULT@SECLEVEL=0' });
      const cbc = await sonda(url, { maxVersion: 'TLSv1.2', ciphers: 'ECDHE-ECDSA-AES128-SHA:ECDHE-RSA-AES128-SHA:AES128-SHA:@SECLEVEL=0' });
      const v12 = await sonda(url, { minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' });
      const v13 = await sonda(url, { minVersion: 'TLSv1.3' });
      const bien = !v11.ok && !cbc.ok && v12.ok && /GCM|CHACHA20/.test(v12.suite) && v12.suite.startsWith('ECDHE') && v13.ok;
      ok &&= bien;
      partes.push(`${nombre}: 1.0/1.1 ${v11.ok ? 'ACEPTADO' : 'rechazado'}, CBC ${cbc.ok ? 'ACEPTADO' : 'rechazado'}, 1.2 → ${v12.suite ?? v12.error}, 1.3 → ${v13.suite ?? v13.error}`);
    }
    return [ok, partes.join('; ')];
  });

  await caso('PS-02', 'Validar la cadena, el algoritmo, el nombre y la vigencia de los certificados', '8.24 · 7.8.3', async () => {
    const partes = [];
    let ok = true;
    for (const [nombre, url] of destinos) {
      const r = await sonda(url, {});
      const c = r.cert;
      const dias = Math.round((Date.parse(c.validTo) - Date.parse(c.validFrom)) / 86_400_000);
      const curva = c.publicKey.asymmetricKeyDetails?.namedCurve;
      const bien = r.autorizado && c.checkIssued(ca) && c.verify(ca.publicKey) && curva === 'prime256v1' && c.checkHost('localhost') && dias <= 398;
      ok &&= Boolean(bien);
      partes.push(`${nombre}: emitido por "${ca.subject.split('\n').pop()}", ECDSA ${curva}, ${dias} días, localhost ${c.checkHost('localhost') ? 'sí' : 'no'}`);
    }
    return [ok, partes.join('; ')];
  });

  await caso('PS-03', 'Ingresar por HTTP y revisar la cabecera HSTS por HTTPS', '8.24 · 7.8.1', async () => {
    // En Docker los redireccionadores HTTP no se publican (solo HTTPS, Tabla 43); en el entorno local responden 308.
    const f = await httpCrudo(`${URLS.frontHttp}/login`);
    const g = await httpCrudo(`${URLS.gatewayHttp}/api/v1/tickets?x=1`);
    const hf = (await fetch(`${URLS.front}/login`, { redirect: 'manual' })).headers.get('strict-transport-security');
    const hg = (await fetch(`${URLS.gateway}/health`)).headers.get('strict-transport-security');
    const seguro = (r, esperado) => r.error === 'ECONNREFUSED' || (r.status === 308 && r.location?.startsWith('https://') && (!esperado || r.location === esperado));
    const texto = (r) => (r.error ? `${r.error} (puerto no publicado)` : `${r.status} ${r.location}`);
    const ok = seguro(f) && seguro(g, `${URLS.gateway}/api/v1/tickets?x=1`) && /max-age=31536000/.test(hf ?? '') && /max-age=31536000/.test(hg ?? '');
    return [ok, `HTTP :4000 → ${texto(f)}; :3000 → ${texto(g)}; HSTS consumidor "${hf}", gateway "${hg}"`];
  });

  await caso('PS-04', 'Conectarse a PostgreSQL sin TLS y con TLS verificando el certificado (verify-full)', '8.24 · 7.8.1 (tránsito interno)', async () => {
    let sinTls;
    try {
      const c = new Client({ ...DB, ssl: false });
      await c.connect();
      await c.end();
      sinTls = 'ACEPTADA';
    } catch (e) {
      sinTls = `rechazada (${e.message.slice(0, 70)})`;
    }
    const c = new Client({ ...DB, ssl: { ca: caPem, rejectUnauthorized: true } });
    await c.connect();
    const { rows: [r] } = await c.query('SELECT version, cipher FROM pg_stat_ssl WHERE pid = pg_backend_pid()');
    await c.end();
    return [sinTls.startsWith('rechazada') && /TLSv1\.[23]/.test(r.version), `sin TLS → ${sinTls}; con TLS → ${r.version} ${r.cipher}`];
  });

  await caso('PS-05', 'Revisar que Keycloak no atienda HTTP, exija HTTPS en el realm y firme con RSA ≥ 3072', '8.24 · 5.17', async () => {
    const h = await httpCrudo(`${URLS.keycloakHttp}/realms/danyris`);
    const realm = await (await kc.admin('')).json();
    const jwks = await (await fetch(`${URLS.keycloak}/realms/danyris/protocol/openid-connect/certs`)).json();
    const firma = jwks.keys.filter((k) => k.use === 'sig');
    const bits = firma.map((k) => `${k.alg} ${Buffer.from(k.n ?? '', 'base64url').length * 8} bits`);
    const ok = Boolean(h.error) && realm.sslRequired === 'all' && firma.every((k) => k.alg === 'RS256' && Buffer.from(k.n, 'base64url').length * 8 >= 3072);
    return [ok, `HTTP :8080 → ${h.error ?? h.status}; sslRequired = ${realm.sslRequired}; claves de firma: ${bits.join(', ')}`];
  });

  await caso('PS-06', 'Enviar al gateway un token con alg "none" y otro firmado con HS256', '8.24 · 7.8.2 (tokens)', async () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const carga = b64({ iss: `${URLS.keycloak}/realms/danyris`, aud: 'danyris-api', sub: 'x', usuarioId: 1, roles: ['super-admi'], exp: Math.floor(Date.now() / 1000) + 300 });
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${carga}.`;
    const hs = `${b64({ alg: 'HS256', typ: 'JWT' })}.${carga}.${require('crypto').createHmac('sha256', 'clave').update(`${b64({ alg: 'HS256', typ: 'JWT' })}.${carga}`).digest('base64url')}`;
    const r1 = await fetch(`${URLS.gateway}/api/v1/tickets`, { headers: { Authorization: `Bearer ${none}` } });
    const r2 = await fetch(`${URLS.gateway}/api/v1/tickets`, { headers: { Authorization: `Bearer ${hs}` } });
    return [r1.status === 401 && r2.status === 401, `alg none → ${r1.status}; HS256 → ${r2.status}`];
  });

  let respaldo = null;
  await caso('PS-07', 'Ejecutar un respaldo (pg_dump de tickets, activos y Keycloak + adjuntos) cifrado con AES-256-GCM', '8.13 · 7.9.2', async () => {
    const r = sh(`${RESPALDOS} node respaldar.js --una-vez --json`);
    const linea = (r.stdout || '').trim().split('\n').filter((l) => l.startsWith('{')).pop();
    if (r.status !== 0 || !linea) throw new Error((r.stderr || r.stdout).trim().split('\n').pop());
    respaldo = JSON.parse(linea);
    const tls13 = (r.stdout.match(/TLSv1\.[23] \S+/g) ?? []).length;
    return [respaldo.estado === 'correcto' && respaldo.archivos >= 4 && tls13 >= 3, `${respaldo.respaldo}: ${respaldo.archivos} archivos, ${respaldo.bytes} bytes cifrados, ${tls13} conexiones TLS a PostgreSQL, segunda copia: ${respaldo.copia ? 'sí' : 'no'}`];
  });

  await caso('PS-08', 'Verificar la firma del manifiesto y las huellas del respaldo (también con OpenSSL)', '8.13 · 8.24 · 7.9.3', async () => {
    const r = sh(`${RESPALDOS} node restaurar.js verificar --ultimo`);
    const v = JSON.parse(r.stdout);
    const o = sh(`${RESPALDOS} sh -c "cd \\$(ls -d /respaldos/2*Z ${process.env.RESPALDO_DESTINO ? `${process.env.RESPALDO_DESTINO}/2*Z` : ''} 2>/dev/null | sort | tail -n 1) && sha256sum -c SHA256SUMS >/dev/null && sha512sum -c SHA512SUMS >/dev/null && openssl x509 -in firma-respaldos.crt -pubkey -noout > /tmp/firma.pub && openssl dgst -sha384 -verify /tmp/firma.pub -signature manifiesto.json.sig manifiesto.json"`);
    const openssl = (o.stdout + o.stderr).trim();
    return [v.correcto && /Verified OK/.test(openssl), `firma ${v.firma.firmaValida ? 'válida' : 'INVÁLIDA'}, emitida por la CA: ${v.firma.cadenaValida}, ${v.archivos.filter((a) => a.sha256 && a.sha512).length}/${v.archivos.length} archivos con SHA-256 y SHA-512 coincidentes; sha256sum/sha512sum + OpenSSL: ${openssl.split('\n').pop()}`];
  });

  await caso('PS-09', 'Alterar un byte de una copia del respaldo y volver a verificarla', '8.13 · 7.9.3', async () => {
    const o = sh(`${RESPALDOS} sh -c "u=\\$(ls -d /respaldos/2*Z ${process.env.RESPALDO_DESTINO ? `${process.env.RESPALDO_DESTINO}/2*Z` : ''} 2>/dev/null | sort | tail -n 1); rm -rf /tmp/alterado && cp -r \\$u /tmp/alterado && printf X | dd of=/tmp/alterado/tickets.dump.enc bs=1 seek=200 conv=notrunc 2>/dev/null; node restaurar.js verificar /tmp/alterado; echo codigo=\\$?; rm -rf /tmp/alterado"`);
    const codigo = /codigo=(\d+)/.exec(o.stdout)?.[1];
    const v = JSON.parse(o.stdout.slice(0, o.stdout.lastIndexOf('}') + 1));
    const t = v.archivos.find((a) => a.nombre === 'tickets.dump.enc');
    return [codigo !== '0' && v.correcto === false && !t.sha512, `verificación → correcto=${v.correcto} (código ${codigo}); tickets.dump.enc SHA-512 ${t.sha512 ? 'coincide' : 'NO coincide'}; no se restaura`];
  });

  await caso('PS-10', 'Restaurar el último respaldo en bases aisladas y comparar los conteos de filas', '8.13 · 7.9.4 (Tabla 51)', async () => {
    const r = sh(RESTAURACION);
    const acta = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
    const bases = acta.bases.map((b) => `${b.base} ${b.filas} filas ${b.conteosCoinciden ? '=' : '≠'}`).join(', ');
    return [acta.correcto, `${bases}; adjuntos ${acta.adjuntos?.archivos}/${acta.adjuntos?.esperados} (SHA-512 verificados: ${acta.adjuntos?.sha512Verificados}); ${acta.segundos} s; acta ${path.basename(acta.actaArchivo ?? '')}`];
  });

  let tokenAdmin;
  await kc.admin('/attack-detection/brute-force/users', { method: 'DELETE' });
  await kc.conClienteDePruebas(async (cliente) => {
    tokenAdmin = (await kc.token(cliente, 'admin@andina.test')).cuerpo.access_token;
  });
  const api = (ruta, init = {}) => fetch(`${URLS.gateway}/api/v1${ruta}`, { ...init, headers: { Authorization: `Bearer ${tokenAdmin}`, ...(init.headers || {}) } });

  await caso('PS-11', 'Subir un adjunto y comparar sus huellas con las calculadas localmente y con Repr-Digest', '8.24 · integridad', async () => {
    const lista = await (await api('/tickets?limit=50')).json();
    const t = lista.data.find((x) => x.status !== 'completado');
    const contenido = Buffer.from(`%PDF-1.7\n% evidencia de pruebas de seguridad ${Date.now()}\n`);
    const form = new FormData();
    form.append('archivos', new Blob([contenido], { type: 'application/pdf' }), 'evidencia-ps11.pdf');
    const r = await (await api(`/tickets/${t.id}/adjuntos`, { method: 'POST', body: form })).json();
    const h = r.data[0].huellas;
    const esperado = { sha256: createHash('sha256').update(contenido).digest('hex'), sha512: createHash('sha512').update(contenido).digest('hex') };
    const d = await api(r.data[0].url.replace('/api/v1', ''));
    const digest = d.headers.get('repr-digest') ?? '';
    const ok = h.sha256 === esperado.sha256 && h.sha512 === esperado.sha512 && digest.includes(Buffer.from(esperado.sha512, 'hex').toString('base64'));
    return [ok, `ticket ${t.id}: SHA-256 ${h.sha256.slice(0, 16)}… y SHA-512 ${h.sha512.slice(0, 16)}… coinciden; Repr-Digest presente: ${Boolean(digest)}`];
  });

  await caso('PS-12', 'Obtener una constancia de conformidad firmada, verificarla y alterarla', '8.24 · firma digital', async () => {
    const lista = await (await api('/tickets?status=completado&limit=5')).json();
    const t = lista.data[0];
    const c = (await (await api(`/tickets/${t.id}/constancia`)).json()).data;
    const cert = new X509Certificate(c.firma.certificado);
    const valida = (d) => verify('sha384', Buffer.from(d.firma.canonico), createPublicKey(cert.publicKey.export({ type: 'spki', format: 'pem' })), Buffer.from(d.firma.valor, 'base64'));
    const alterada = { ...c, firma: { ...c.firma, canonico: c.firma.canonico.replace(/"prioridad":"[^"]+"/, '"prioridad":"muy_bajo"') } };
    const curva = cert.publicKey.asymmetricKeyDetails?.namedCurve;
    const ok = valida(c) && cert.checkIssued(ca) && cert.verify(ca.publicKey) && !valida(alterada) && curva === 'secp384r1';
    return [ok, `ticket ${t.id}: firma ${c.firma.algoritmo} válida con el certificado "${cert.subject.split('\n').pop()}" (${curva}) emitido por la CA; con un dato cambiado → ${valida(alterada) ? 'VÁLIDA' : 'inválida'}`];
  });

  await caso('PS-13', 'Buscar secretos en el repositorio y en las variables de entorno de los contenedores', '5.17 · 7.11', async () => {
    const r = sh('node scripts/escanear-secretos.js');
    let entorno = 'Docker no disponible';
    let entornoOk = true;
    const d = sh('docker compose ps -q');
    if (d.status === 0 && d.stdout.trim()) {
      const ins = sh(`docker inspect ${d.stdout.trim().split('\n').join(' ')} --format "{{range .Config.Env}}{{println .}}{{end}}"`);
      const sospechosas = ins.stdout.split('\n').filter((l) => /(PASSWORD|SECRET|CLAVE)=/i.test(l) && !/_FILE=/.test(l));
      entornoOk = sospechosas.length === 0;
      entorno = entornoOk ? 'ningún contenedor recibe secretos en variables (solo *_FILE → /run/secrets)' : `variables con secretos: ${sospechosas.map((l) => l.split('=')[0]).join(', ')}`;
    }
    return [r.status === 0 && entornoOk, `${r.stdout.trim() || r.stderr.trim().split('\n')[0]}; ${entorno}`];
  });

  await caso('PS-14', 'Auditar las dependencias de producción de todos los componentes', '8.8 · 7.10', async () => {
    const r = sh('node scripts/auditar.js');
    return [r.status === 0, r.stdout.trim().split('\n').filter((l) => /^[✔✗?]/.test(l)).join('; ')];
  });

  await caso('PS-15', 'Abrir la consola y la API de administración de Keycloak por el puerto público y por el de administración', '8.20 · 8.22 · 8.2', async () => {
    const rutas = ['/admin/master/console/', '/admin/realms/danyris/users', '/realms/master/protocol/openid-connect/token', '/%61dmin/'];
    const publico = [];
    for (const r of rutas) publico.push(`${r} → ${(await fetch(`${URLS.keycloak}${r}`, { redirect: 'manual' })).status}`);
    const login = (await fetch(`${URLS.keycloak}/realms/danyris/.well-known/openid-configuration`)).status;
    let local;
    try {
      local = (await fetch(`${URLS.keycloakAdmin}/admin/master/console/`, { redirect: 'manual' })).status;
    } catch (e) {
      local = e.cause?.code || e.message;
    }
    const ok = publico.every((p) => p.endsWith('→ 403')) && login === 200 && local === 200;
    return [ok, `puerto público ${URLS.keycloak}: ${publico.join(', ')}; inicio de sesión OIDC → ${login}; consola en ${URLS.keycloakAdmin} (solo 127.0.0.1) → ${local}`];
  });

  await caso('PS-16', 'Adjuntar el archivo de prueba antimalware EICAR (dentro de un .docx) a un ticket', '8.7 · 7.6.3', async () => {
    const lista = await (await api('/tickets?limit=50')).json();
    const t = lista.data.find((x) => x.status !== 'completado');
    const antes = (await (await api(`/tickets/${t.id}/adjuntos`)).json()).data.length;
    const form = new FormData();
    form.append('archivos', new Blob([docxEicar()]), 'informe-ps16.docx');
    const r = await api(`/tickets/${t.id}/adjuntos`, { method: 'POST', body: form });
    const cuerpo = await r.json();
    const despues = (await (await api(`/tickets/${t.id}/adjuntos`)).json()).data.length;
    const ok = r.status === 422 && cuerpo.type === 'urn:danyris:problema:archivo-malicioso' && antes === despues;
    return [ok, `ticket ${t.id}: ${r.status} ${cuerpo.type?.split(':').pop()} — "${cuerpo.detail}"; adjuntos antes ${antes}, después ${despues}`];
  });

  await caso('PS-17', 'Borrar y modificar el historial de auditoría con la cuenta administradora de PostgreSQL', '8.15 · 5.28', async () => {
    const c = new Client({ ...DB, user: 'postgres', password: process.env.DB_ADMIN_PASSWORD || secretoLocal('postgres-tickets'), ssl: { ca: caPem, rejectUnauthorized: true } });
    await c.connect();
    const intentos = [];
    try {
      const antes = (await c.query('SELECT count(*)::int AS n FROM ticket_history')).rows[0].n;
      for (const [nombre, sql] of [
        ['DELETE', 'DELETE FROM ticket_history WHERE id = (SELECT min(id) FROM ticket_history)'],
        ['UPDATE', "UPDATE ticket_history SET mensaje = 'alterado por PS-17' WHERE id = (SELECT max(id) FROM ticket_history)"],
        ['TRUNCATE', 'TRUNCATE ticket_history CASCADE'],
      ]) {
        try {
          await c.query(sql);
          intentos.push(`${nombre} ACEPTADO`);
        } catch (e) {
          intentos.push(`${nombre} denegado (${e.message.includes('DANYRIS-AUDITORIA') ? 'DANYRIS-AUDITORIA' : e.message.slice(0, 40)})`);
        }
      }
      const despues = (await c.query('SELECT count(*)::int AS n FROM ticket_history')).rows[0].n;
      const ok = intentos.every((i) => i.includes('denegado (DANYRIS-AUDITORIA)')) && antes === despues;
      return [ok, `cuenta postgres (superusuario): ${intentos.join(', ')}; filas ${antes} → ${despues}; el intento queda en el registro de PostgreSQL (alerta Wazuh 100131)`];
    } finally {
      await c.end();
    }
  });

  const ok = resultados.filter((r) => r.ok).length;
  const fecha = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
  const md = [
    '# Pruebas de seguridad — criptografía, accesos, antimalware, auditoría, secretos, respaldos y vulnerabilidades',
    '',
    `Ejecución: ${fecha} (hora de Lima) · ${ok}/${resultados.length} cumplen · \`npm run test:seguridad\``,
    '',
    '| ID | Prueba | Resultado obtenido | ¿Cumple? | Control |',
    '|---|---|---|---|---|',
    ...resultados.map((r) => `| ${r.id} | ${r.prueba} | ${r.obtenido.replace(/\|/g, '/')} | ${r.ok ? 'Sí' : 'No'} | ${r.control} |`),
    '',
  ].join('\n');
  const salida = path.join(RAIZ_REPO, 'otras', 'evidencias', 'pruebas-seguridad.md');
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  fs.writeFileSync(salida, md);
  console.log(`\n${ok}/${resultados.length} cumplen · informe: otras/evidencias/pruebas-seguridad.md`);
  if (ok !== resultados.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`\nError: ${e.message}`);
  process.exit(1);
});
