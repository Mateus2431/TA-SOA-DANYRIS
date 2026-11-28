import { readFileSync } from 'fs';
import { createServer } from 'http';
import type { SecureVersion } from 'tls';
import type { HttpsOptions } from '@nestjs/common/interfaces/external/https-options.interface';

/**
 * Configuración TLS de los servidores (apartados 7.8.1 y 7.8.2 del plan de seguridad):
 *  - TLS 1.3 y, solo por compatibilidad, TLS 1.2 con suites AEAD (AES-GCM, ChaCha20-Poly1305) y ECDHE;
 *    SSL, TLS 1.0/1.1, RC4, 3DES, CBC y las suites sin secreto perfecto hacia adelante quedan fuera;
 *  - certificado X.509 con clave ECDSA P-256 emitido por la CA del laboratorio (npm run preparar).
 * Se activa con TLS_CERT_FILE y TLS_KEY_FILE (secretos de Docker); sin ellas el servicio usa HTTP
 * (solo para desarrollo local y pruebas automatizadas).
 */
export const SUITES_TLS = [
  'TLS_AES_256_GCM_SHA384',
  'TLS_CHACHA20_POLY1305_SHA256',
  'TLS_AES_128_GCM_SHA256',
  'ECDHE-ECDSA-AES256-GCM-SHA384',
  'ECDHE-ECDSA-CHACHA20-POLY1305',
  'ECDHE-ECDSA-AES128-GCM-SHA256',
  'ECDHE-RSA-AES256-GCM-SHA384',
  'ECDHE-RSA-CHACHA20-POLY1305',
  'ECDHE-RSA-AES128-GCM-SHA256',
].join(':');

export function opcionesTls(): HttpsOptions | undefined {
  // HttpsOptions de Nest no declara todas las opciones de tls.createSecureContext; se pasan igual a https.createServer.
  const cert = process.env.TLS_CERT_FILE;
  const key = process.env.TLS_KEY_FILE;
  if (!cert || !key) return undefined;
  const opciones: HttpsOptions & { minVersion: SecureVersion; ecdhCurve: string } = {
    cert: readFileSync(cert),
    key: readFileSync(key),
    minVersion: 'TLSv1.2',
    ciphers: SUITES_TLS,
    honorCipherOrder: true,
    ecdhCurve: 'X25519:prime256v1:secp384r1',
  };
  return opciones;
}

export const esquema = (tls: HttpsOptions | undefined) => (tls ? 'https' : 'http');

/**
 * Servidor HTTP que solo redirige a HTTPS (308, conserva método y cuerpo). Se usa en los puntos de
 * entrada públicos (gateway); los servicios internos no publican HTTP.
 */
export function redirigirAHttps(puertoHttp: number, puertoHttps: number) {
  return createServer((req, res) => {
    const host = (req.headers.host ?? 'localhost').replace(/:\d+$/, '');
    res.writeHead(308, { Location: `https://${host}:${puertoHttps}${req.url ?? '/'}`, 'Content-Length': '0' });
    res.end();
  }).listen(puertoHttp, '0.0.0.0');
}
