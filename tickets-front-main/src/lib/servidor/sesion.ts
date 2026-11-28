import 'server-only';
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { NextRequest, NextResponse } from 'next/server';
import { configuracion } from './config';

/**
 * Sesión del consumidor web (patrón BFF, apartado 7.11.3 del plan de seguridad):
 * - El inicio de sesión es el flujo de código de autorización + PKCE (S256) de OpenID Connect contra Keycloak.
 * - Los tokens NUNCA llegan al JavaScript del navegador: viajan en cookies HttpOnly, SameSite=Strict
 *   (y Secure con HTTPS), cifradas con AES-256-GCM (clave derivada con HKDF-SHA-256 de SESSION_SECRET).
 * - El token de acceso dura 5 minutos; antes de vencer se renueva con el token de actualización,
 *   que Keycloak rota en cada uso (un token reutilizado invalida la sesión).
 */

export const COOKIE_ACCESO = 'danyris_at';
export const COOKIE_ACTUALIZACION = 'danyris_rt';
export const COOKIE_ID = 'danyris_it';
export const COOKIE_FLUJO = 'danyris_oidc';

let claveCache: Buffer | undefined;
function clave() {
  if (!claveCache) {
    const { secretoSesion } = configuracion();
    claveCache = Buffer.from(hkdfSync('sha256', secretoSesion, 'danyris-bff', 'cookies-de-sesion', 32));
  }
  return claveCache;
}

/** Cifra y autentica un valor (AES-256-GCM, IV aleatorio de 96 bits, nombre de la cookie como dato asociado). */
export function sellar(nombre: string, valor: unknown): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', clave(), iv);
  c.setAAD(Buffer.from(nombre));
  const cifrado = Buffer.concat([c.update(JSON.stringify(valor), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), cifrado]).toString('base64url');
}

/** Descifra un valor sellado; si fue alterado o es de otra cookie devuelve null. */
export function abrir<T>(nombre: string, sellado: string | undefined): T | null {
  if (!sellado) return null;
  try {
    const b = Buffer.from(sellado, 'base64url');
    const d = createDecipheriv('aes-256-gcm', clave(), b.subarray(0, 12));
    d.setAAD(Buffer.from(nombre));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function opcionesCookie(maxAge: number, sameSite: 'strict' | 'lax' = 'strict') {
  return { httpOnly: true, secure: configuracion().cookiesSeguras, sameSite, path: '/', maxAge };
}

// ───────────── OpenID Connect ─────────────

const b64url = (b: Buffer) => b.toString('base64url');
export const aleatorio = () => b64url(randomBytes(32));
export const desafioPkce = (verificador: string) => b64url(createHash('sha256').update(verificador).digest());

export interface Tokens {
  access_token: string;
  refresh_token: string;
  id_token?: string;
  expires_in: number;
  refresh_expires_in: number;
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
/** Verifica la firma, emisor, audiencia y nonce del token de identidad (RS256, claves del realm). */
export async function verificarIdToken(idToken: string, nonce: string) {
  const cfg = configuracion();
  jwks ??= createRemoteJWKSet(new URL(`${cfg.emisorInterno}/protocol/openid-connect/certs`));
  const { payload } = await jwtVerify(idToken, jwks, { issuer: cfg.emisor, audience: cfg.clienteId, algorithms: ['RS256'] });
  if (payload.nonce !== nonce) throw new Error('nonce no coincide');
  return payload;
}

async function llamarToken(parametros: Record<string, string>): Promise<Tokens> {
  const cfg = configuracion();
  const r = await fetch(`${cfg.emisorInterno}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${encodeURIComponent(cfg.clienteId)}:${encodeURIComponent(cfg.clienteSecreto)}`).toString('base64')}`,
    },
    body: new URLSearchParams(parametros).toString(),
    cache: 'no-store',
  });
  if (!r.ok) throw new Error(`Keycloak respondió ${r.status} en el endpoint de tokens`);
  return (await r.json()) as Tokens;
}

export function canjearCodigo(codigo: string, verificador: string) {
  return llamarToken({
    grant_type: 'authorization_code',
    code: codigo,
    redirect_uri: `${configuracion().appUrl}/api/auth/callback`,
    code_verifier: verificador,
  });
}

/** Renovaciones en curso por token de actualización: evita usar dos veces el mismo (rotación). */
const enCurso = new Map<string, Promise<Tokens>>();
export function renovar(refreshToken: string) {
  let p = enCurso.get(refreshToken);
  if (!p) {
    p = llamarToken({ grant_type: 'refresh_token', refresh_token: refreshToken }).finally(() =>
      setTimeout(() => enCurso.delete(refreshToken), 10_000),
    );
    enCurso.set(refreshToken, p);
  }
  return p;
}

/** Cierra la sesión en Keycloak (revoca el token de actualización y la sesión SSO). */
export async function cerrarEnKeycloak(refreshToken: string) {
  const cfg = configuracion();
  await fetch(`${cfg.emisorInterno}/protocol/openid-connect/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: cfg.clienteId, client_secret: cfg.clienteSecreto, refresh_token: refreshToken }).toString(),
    cache: 'no-store',
  }).catch(() => undefined);
}

// ───────────── Cookies de sesión ─────────────

interface Acceso {
  token: string;
  vence: number;
}

export function guardarTokens(res: NextResponse, t: Tokens) {
  res.cookies.set(COOKIE_ACCESO, sellar(COOKIE_ACCESO, { token: t.access_token, vence: Date.now() + t.expires_in * 1000 }), opcionesCookie(t.expires_in));
  res.cookies.set(COOKIE_ACTUALIZACION, sellar(COOKIE_ACTUALIZACION, t.refresh_token), opcionesCookie(t.refresh_expires_in || 1800));
}

export function borrarSesion(res: NextResponse) {
  for (const n of [COOKIE_ACCESO, COOKIE_ACTUALIZACION, COOKIE_ID]) res.cookies.set(n, '', opcionesCookie(0));
}

/**
 * Devuelve un token de acceso vigente para la solicitud, renovándolo si vence en menos de 30 s.
 * `renovados` trae los tokens nuevos para que la ruta los guarde en la respuesta.
 */
export async function tokenVigente(req: NextRequest): Promise<{ token: string | null; renovados?: Tokens }> {
  const acceso = abrir<Acceso>(COOKIE_ACCESO, req.cookies.get(COOKIE_ACCESO)?.value);
  if (acceso && acceso.vence - Date.now() > 30_000) return { token: acceso.token };
  const refresh = abrir<string>(COOKIE_ACTUALIZACION, req.cookies.get(COOKIE_ACTUALIZACION)?.value);
  if (!refresh) return { token: null };
  try {
    const nuevos = await renovar(refresh);
    return { token: nuevos.access_token, renovados: nuevos };
  } catch {
    return { token: null };
  }
}
