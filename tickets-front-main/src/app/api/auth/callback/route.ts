import { NextRequest, NextResponse } from 'next/server';
import { configuracion } from '@/lib/servidor/config';
import {
  abrir,
  canjearCodigo,
  COOKIE_FLUJO,
  COOKIE_ID,
  guardarTokens,
  opcionesCookie,
  sellar,
  verificarIdToken,
} from '@/lib/servidor/sesion';

export const dynamic = 'force-dynamic';

interface Flujo {
  state: string;
  nonce: string;
  verificador: string;
  volver: string;
}

/** Regreso desde Keycloak: valida state, canjea el código con el verificador PKCE y abre la sesión. */
export async function GET(req: NextRequest) {
  const cfg = configuracion();
  const p = req.nextUrl.searchParams;
  const flujo = abrir<Flujo>(COOKIE_FLUJO, req.cookies.get(COOKIE_FLUJO)?.value);
  const error = (motivo: string) => {
    const r = NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(motivo)}`, cfg.appUrl));
    r.cookies.set(COOKIE_FLUJO, '', opcionesCookie(0, 'lax'));
    return r;
  };
  if (p.get('error')) return error(p.get('error_description') ?? p.get('error')!);
  if (!flujo || !p.get('code') || p.get('state') !== flujo.state) return error('La solicitud de inicio de sesión no es válida o expiró.');
  try {
    const tokens = await canjearCodigo(p.get('code')!, flujo.verificador);
    if (!tokens.id_token) return error('Keycloak no devolvió el token de identidad.');
    await verificarIdToken(tokens.id_token, flujo.nonce);
    const res = NextResponse.redirect(new URL(flujo.volver, cfg.appUrl));
    guardarTokens(res, tokens);
    res.cookies.set(COOKIE_ID, sellar(COOKIE_ID, tokens.id_token), opcionesCookie(tokens.refresh_expires_in || 1800));
    res.cookies.set(COOKIE_FLUJO, '', opcionesCookie(0, 'lax'));
    return res;
  } catch {
    return error('No se pudo completar el inicio de sesión.');
  }
}
