import { NextRequest, NextResponse } from 'next/server';
import { configuracion } from '@/lib/servidor/config';
import { borrarSesion, guardarTokens, tokenVigente } from '@/lib/servidor/sesion';

export const dynamic = 'force-dynamic';

/** Sesión actual para la interfaz: perfil y empresa (GET /auth/sesion de la API), sin exponer tokens. */
export async function GET(req: NextRequest) {
  const { token, renovados } = await tokenVigente(req);
  if (!token) {
    const r = NextResponse.json({ autenticado: false }, { status: 401 });
    borrarSesion(r);
    return r;
  }
  const api = await fetch(`${configuracion().apiUrl}/auth/sesion`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  }).catch(() => null);
  if (!api || !api.ok) {
    const r = NextResponse.json({ autenticado: false, motivo: api ? api.status : 'api-no-disponible' }, { status: api?.status === 401 ? 401 : 503 });
    if (api?.status === 401) borrarSesion(r);
    return r;
  }
  const { data } = await api.json();
  const res = NextResponse.json({ autenticado: true, ...data });
  if (renovados) guardarTokens(res, renovados);
  return res;
}
