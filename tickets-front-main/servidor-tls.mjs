// Punto de entrada HTTPS del consumidor web (apartado 7.8.1 del plan de seguridad).
//
// El servidor de Next.js (salida "standalone") no admite TLS en producción, así que este proceso:
//   1. inicia server.js de Next.js escuchando solo en 127.0.0.1 (no es accesible fuera del contenedor);
//   2. termina TLS en HTTPS_PORT (TLS 1.3 y TLS 1.2 solo con suites AEAD + ECDHE, certificado ECDSA P-256
//      de la CA del laboratorio) y reenvía cada solicitud a Next.js;
//   3. añade HSTS a todas las respuestas y redirige HTTP_REDIRECT_PORT (HTTP) a HTTPS con 308.
//
// Variables: TLS_CERT_FILE, TLS_KEY_FILE, HTTPS_PORT (4443), HTTP_REDIRECT_PORT (4000), NEXT_PORT (3000).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';

const HTTPS_PORT = Number(process.env.HTTPS_PORT ?? 4443);
const HTTP_REDIRECT_PORT = Number(process.env.HTTP_REDIRECT_PORT ?? 4000);
const NEXT_PORT = Number(process.env.NEXT_PORT ?? 3000);
const HSTS = 'max-age=31536000; includeSubDomains';
const SUITES = [
  'TLS_AES_256_GCM_SHA384', 'TLS_CHACHA20_POLY1305_SHA256', 'TLS_AES_128_GCM_SHA256',
  'ECDHE-ECDSA-AES256-GCM-SHA384', 'ECDHE-ECDSA-CHACHA20-POLY1305', 'ECDHE-ECDSA-AES128-GCM-SHA256',
  'ECDHE-RSA-AES256-GCM-SHA384', 'ECDHE-RSA-CHACHA20-POLY1305', 'ECDHE-RSA-AES128-GCM-SHA256',
].join(':');

if (!process.env.TLS_CERT_FILE || !process.env.TLS_KEY_FILE) {
  console.error('Faltan TLS_CERT_FILE y TLS_KEY_FILE (ejecute "npm run preparar" en apis/).');
  process.exit(1);
}

const next = spawn(process.execPath, ['server.js'], {
  stdio: 'inherit',
  env: { ...process.env, PORT: String(NEXT_PORT), HOSTNAME: '127.0.0.1' },
});
next.on('exit', (code) => process.exit(code ?? 1));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => next.kill(s));

const agente = new http.Agent({ keepAlive: true, maxSockets: 256 });

const servidor = https.createServer(
  {
    cert: readFileSync(process.env.TLS_CERT_FILE),
    key: readFileSync(process.env.TLS_KEY_FILE),
    minVersion: 'TLSv1.2',
    ciphers: SUITES,
    honorCipherOrder: true,
    ecdhCurve: 'X25519:prime256v1:secp384r1',
  },
  (req, res) => {
    const ip = req.socket.remoteAddress ?? '';
    const salida = http.request(
      {
        host: '127.0.0.1',
        port: NEXT_PORT,
        method: req.method,
        path: req.url,
        agent: agente,
        headers: {
          ...req.headers,
          'x-forwarded-proto': 'https',
          'x-forwarded-host': req.headers.host ?? '',
          'x-forwarded-for': req.headers['x-forwarded-for'] ? `${req.headers['x-forwarded-for']}, ${ip}` : ip,
        },
      },
      (r) => {
        res.writeHead(r.statusCode ?? 502, { ...r.headers, 'strict-transport-security': HSTS });
        r.pipe(res);
      },
    );
    salida.on('error', () => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8', 'strict-transport-security': HSTS });
      res.end('El consumidor web se está iniciando; intente nuevamente en unos segundos.');
    });
    req.pipe(salida);
  },
);
servidor.listen(HTTPS_PORT, '0.0.0.0', () => console.log(`Consumidor web en https://localhost:${HTTPS_PORT}`));

http
  .createServer((req, res) => {
    const host = (req.headers.host ?? 'localhost').replace(/:\d+$/, '');
    res.writeHead(308, { Location: `https://${host}:${HTTPS_PORT}${req.url ?? '/'}`, 'Content-Length': '0' });
    res.end();
  })
  .listen(HTTP_REDIRECT_PORT, '0.0.0.0', () => console.log(`  http://localhost:${HTTP_REDIRECT_PORT} → redirige a HTTPS`));
