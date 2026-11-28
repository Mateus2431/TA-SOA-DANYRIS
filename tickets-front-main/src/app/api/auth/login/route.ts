import { NextRequest, NextResponse } from 'next/server';
import { configuracion } from '@/lib/servidor/config';
import { aleatorio, COOKIE_FLUJO, desafioPkce, opcionesCookie, sellar } from '@/lib/servidor/sesion';

export const dynamic = 'force-dynamic';

/**
 * Inicio de sesión: redirige a Keycloak con el flujo de código de autorización + PKCE (S256).
 * state y nonce protegen contra CSRF y repetición; el verificador PKCE queda en una cookie cifrada.
 */
export function GET(req: NextRequest) {
  const cfg = configuracion();
  const volver = req.nextUrl.searchParams.get('volver');
  const destino = volver && volver.startsWith('/') && !volver.startsWith('//') ? volver : '/dashboard';
  const flujo = { state: aleatorio(), nonce: aleatorio(), verificador: aleatorio(), volver: destino };
  const url = new URL(`${cfg.emisor}/protocol/openid-connect/auth`);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.clienteId,
    redirect_uri: `${cfg.appUrl}/api/auth/callback`,
    scope: 'openid profile email',
    state: flujo.state,
    nonce: flujo.nonce,
    code_challenge: desafioPkce(flujo.verificador),
    code_challenge_method: 'S256',
  }).toString();
  const res = NextResponse.redirect(url);
  // SameSite=Lax: la cookie debe viajar en la redirección de vuelta desde Keycloak.
  res.cookies.set(COOKIE_FLUJO, sellar(COOKIE_FLUJO, flujo), opcionesCookie(600, 'lax'));
  return res;
}
