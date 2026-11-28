'use strict';
/**
 * Punto de entrada público de Keycloak (apartado 7.6.1, prueba de Nmap de la Tabla 43).
 *
 * Los navegadores necesitan llegar a Keycloak para iniciar sesión (OIDC), pero la consola y la API de
 * administración no deben ser accesibles desde la red de usuarios. Keycloak recomienda filtrar las rutas
 * en un proxy inverso: este servidor publica el puerto 8443 con TLS 1.3/1.2 AEAD y reenvía a Keycloak
 * solo lo necesario para el inicio de sesión. Quedan bloqueadas (403):
 *   /admin/…          consola y API REST de administración
 *   /realms/master/…  realm de administración (con KEYCLOAK_ADMIN_URL se redirige al puerto local 8444)
 *   /metrics, /health información interna
 * La consola de administración sigue disponible solo en el equipo anfitrión: https://localhost:8444/admin
 * (puerto publicado en 127.0.0.1). Cada intento bloqueado se registra para Wazuh (regla 100140).
 */
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const SUITES_TLS = [
  'TLS_AES_256_GCM_SHA384',
  'TLS_CHACHA20_POLY1305_SHA256',
  'TLS_AES_128_GCM_SHA256',
  'ECDHE-ECDSA-AES256-GCM-SHA384',
  'ECDHE-ECDSA-CHACHA20-POLY1305',
  'ECDHE-ECDSA-AES128-GCM-SHA256',
].join(':');

const BLOQUEADAS = [/^\/admin(\/|$)/, /^\/realms\/master(\/|$)/, /^\/(metrics|health)(\/|$)/];
const REALM_ADMINISTRACION = /^\/realms\/master(\/|$)/;

// Cabeceras de un solo salto (RFC 9110 §7.6.1): no se reenvían.
const SALTO = ['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer'];

/**
 * Ruta tal como la interpretaría Keycloak: decodificada, sin parámetros de segmento (;x=y), con las
 * barras repetidas unidas, sin segmentos "." / ".." y en minúsculas. Devuelve null si está mal formada.
 */
function rutaNormalizada(url) {
  let ruta = (url || '/').split('?')[0].split('#')[0];
  try {
    for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(ruta); i++) ruta = decodeURIComponent(ruta);
  } catch {
    return null;
  }
  if (/[\0\\]/.test(ruta)) return null;
  ruta = ruta.replace(/;[^/]*/g, '').replace(/\/{2,}/g, '/');
  const segmentos = [];
  for (const s of ruta.split('/')) {
    if (s === '' || s === '.') continue;
    if (s === '..') segmentos.pop();
    else segmentos.push(s);
  }
  return ('/' + segmentos.join('/')).toLowerCase();
}

function esBloqueada(url) {
  const ruta = rutaNormalizada(url);
  return ruta === null || BLOQUEADAS.some((r) => r.test(ruta));
}

let registroPreparado = false;
function registrar(entrada) {
  const linea = JSON.stringify({ fecha: new Date().toISOString(), componente: 'keycloak-proxy', ...entrada });
  console.log(linea);
  const archivo = process.env.LOG_ARCHIVO;
  if (!archivo) return;
  if (!registroPreparado) {
    fs.mkdirSync(path.dirname(archivo), { recursive: true });
    registroPreparado = true;
  }
  fs.appendFile(archivo, linea + '\n', () => undefined);
}

function ipCliente(req) {
  return (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}

/**
 * Qué hacer con una solicitud al realm master (administración) cuando existe el puerto de administración:
 *  - 'estatica': páginas sin datos que la consola usa para comprobar cookies y el estado de la sesión;
 *  - 'token': canje del código de autorización o renovación de la consola (se valida el cuerpo);
 *  - 'redirigir': navegación de inicio de sesión → 307 al puerto de administración (solo existe en 127.0.0.1);
 *  - 'bloquear': cualquier otra cosa.
 */
function decisionMaster(ruta, metodo) {
  const p = ruta.replace(/^\/realms\/master/, '');
  if (metodo === 'GET' && /^\/protocol\/openid-connect\/(3p-cookies\/step[12]\.html|login-status-iframe\.html(\/init)?)$/.test(p)) return 'estatica';
  if (metodo === 'POST' && p === '/protocol/openid-connect/token') return 'token';
  if (metodo === 'OPTIONS' && p === '/protocol/openid-connect/token') return 'estatica';
  if (/^\/(protocol\/openid-connect\/(auth|logout)|login-actions\/)/.test(p)) return 'redirigir';
  return 'bloquear';
}

/** El canje de tokens del realm master solo se acepta para la consola y sin contraseñas (sin grant "password"). */
function tokenDeConsolaPermitido(cuerpo) {
  const f = new URLSearchParams(cuerpo);
  return f.get('client_id') === 'security-admin-console' && ['authorization_code', 'refresh_token'].includes(f.get('grant_type'));
}

/**
 * Crea el proxy. destino: URL interna de Keycloak. tls: { cert, key } para HTTPS (sin tls, HTTP: solo pruebas).
 * adminUrl (opcional): URL del puerto de administración, que solo escucha en 127.0.0.1 (https://localhost:8444).
 * La consola de administración de Keycloak 26 se sirve en ese puerto, pero su inicio de sesión usa la URL
 * pública del servidor (8443). Con adminUrl: la navegación de inicio de sesión del realm master se redirige
 * (307) al puerto de administración —desde la red de usuarios "localhost" apunta al propio equipo de quien
 * lo intenta, así que no se puede iniciar sesión como administrador por el puerto público—; solo se reenvían
 * las páginas estáticas de comprobación de sesión y el canje de código de la consola, nunca una contraseña.
 */
function crearProxy({ destino, tls, adminUrl }) {
  const base = new URL(destino);
  const cliente = base.protocol === 'https:' ? https : http;
  const agente = new cliente.Agent({ keepAlive: true, maxSockets: 64 });

  const rechazar = (req, res, ip, estado = 403) => {
    registrar({ nivel: 'warn', evento: 'ruta-bloqueada', ip, metodo: req.method, ruta: (req.url || '').split('?')[0].slice(0, 200), estado });
    res.writeHead(403, { 'Content-Type': 'application/problem+json', 'Cache-Control': 'no-store' });
    res.end(
      JSON.stringify({
        type: 'urn:danyris:problema:sin-permiso',
        title: 'Sin permiso para esta operación',
        status: 403,
        detail: 'La administración de Keycloak no está disponible desde la red de usuarios.',
      }),
    );
  };

  const reenviar = (req, res, ip, cuerpo) => {
    const cabeceras = { ...req.headers };
    for (const h of SALTO) delete cabeceras[h];
    const previo = req.headers['x-forwarded-for'];
    cabeceras['x-forwarded-for'] = previo ? `${previo}, ${ip}` : ip;
    cabeceras['x-forwarded-proto'] = tls ? 'https' : 'http';
    cabeceras['x-forwarded-host'] = req.headers.host || base.host;
    cabeceras['x-forwarded-port'] = String(req.socket.localPort);
    if (cuerpo) cabeceras['content-length'] = String(cuerpo.length);

    const salida = cliente.request(
      {
        protocol: base.protocol,
        hostname: base.hostname,
        port: base.port,
        method: req.method,
        path: req.url,
        headers: cabeceras,
        agent: agente,
        servername: base.hostname,
        timeout: 30000,
      },
      (respuesta) => {
        const h = { ...respuesta.headers };
        for (const x of SALTO) delete h[x];
        res.writeHead(respuesta.statusCode || 502, h);
        respuesta.pipe(res);
      },
    );
    salida.on('timeout', () => salida.destroy(new Error('Keycloak no respondió a tiempo')));
    salida.on('error', (e) => {
      registrar({ nivel: 'error', evento: 'keycloak-no-disponible', ip, motivo: e.message });
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/problem+json' });
        res.end(JSON.stringify({ type: 'urn:danyris:problema:servicio-no-disponible', title: 'Servicio no disponible', status: 502 }));
      } else res.destroy();
    });
    if (cuerpo) salida.end(cuerpo);
    else req.pipe(salida);
  };

  const manejador = (req, res) => {
    const ip = ipCliente(req);
    if (!esBloqueada(req.url)) return reenviar(req, res, ip);
    const ruta = rutaNormalizada(req.url);
    if (!adminUrl || !ruta || !REALM_ADMINISTRACION.test(ruta)) return rechazar(req, res, ip);

    const decision = decisionMaster(ruta, req.method);
    if (decision === 'estatica') return reenviar(req, res, ip);
    if (decision === 'redirigir') {
      registrar({ nivel: 'warn', evento: 'ruta-bloqueada', ip, metodo: req.method, ruta: (req.url || '').split('?')[0].slice(0, 200), estado: 307 });
      res.writeHead(307, { Location: `${adminUrl.replace(/\/+$/, '')}${req.url}`, 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (decision === 'token') {
      const partes = [];
      let total = 0;
      req.on('data', (d) => {
        total += d.length;
        if (total > 16384) req.destroy();
        else partes.push(d);
      });
      req.on('end', () => {
        const cuerpo = Buffer.concat(partes);
        if (tokenDeConsolaPermitido(cuerpo.toString('utf8'))) reenviar(req, res, ip, cuerpo);
        else rechazar(req, res, ip);
      });
      return;
    }
    return rechazar(req, res, ip);
  };

  return tls
    ? https.createServer({ ...tls, minVersion: 'TLSv1.2', ciphers: SUITES_TLS, honorCipherOrder: true, ecdhCurve: 'X25519:prime256v1:secp384r1' }, manejador)
    : http.createServer(manejador);
}

module.exports = { crearProxy, esBloqueada, rutaNormalizada, decisionMaster, tokenDeConsolaPermitido };

if (require.main === module) {
  const cert = process.env.TLS_CERT_FILE;
  const key = process.env.TLS_KEY_FILE;
  const puerto = Number(process.env.PORT || 8443);
  const destino = process.env.KEYCLOAK_INTERNO || 'https://keycloak:8443';
  const adminUrl = process.env.KEYCLOAK_ADMIN_URL || undefined;
  const tls = cert && key ? { cert: fs.readFileSync(cert), key: fs.readFileSync(key) } : undefined;
  crearProxy({ destino, tls, adminUrl }).listen(puerto, '0.0.0.0', () => {
    console.log(`Keycloak público en ${tls ? 'https' : 'http'}://0.0.0.0:${puerto} → ${destino} (sin /admin ni /realms/master)`);
  });
}
