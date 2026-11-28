import { NextRequest, NextResponse } from 'next/server';
import { abrir, borrarSesion, cerrarEnKeycloak, COOKIE_ACTUALIZACION } from '@/lib/servidor/sesion';
import { solicitudConfiable } from '@/lib/servidor/proteccion';

export const dynamic = 'force-dynamic';

/** Cierre de sesión: revoca la sesión en Keycloak y borra las cookies (control 5.18). */
export async function POST(req: NextRequest) {
  if (!solicitudConfiable(req)) return NextResponse.json({ error: 'origen no permitido' }, { status: 403 });
  const refresh = abrir<string>(COOKIE_ACTUALIZACION, req.cookies.get(COOKIE_ACTUALIZACION)?.value);
  if (refresh) await cerrarEnKeycloak(refresh);
  const res = NextResponse.json({ cerrada: true });
  borrarSesion(res);
  return res;
}
