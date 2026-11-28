import { NextRequest, NextResponse } from 'next/server';
import { configuracion } from '@/lib/servidor/config';
import { solicitudConfiable } from '@/lib/servidor/proteccion';
import { borrarSesion, guardarTokens, tokenVigente } from '@/lib/servidor/sesion';

export const dynamic = 'force-dynamic';

/** Cabeceras que se copian de la respuesta del API Gateway al navegador. */
const CABECERAS = ['content-type', 'content-disposition', 'x-request-id', 'ratelimit', 'ratelimit-policy', 'retry-after', 'etag'];

/**
 * Pasarela del consumidor web hacia el API Gateway (Backend-for-Frontend):
 *   /api/bff/<recurso>  →  {API_URL}/<recurso>   con  Authorization: Bearer <token de la cookie>
 * El navegador nunca ve el token. Las respuestas (incluidos errores RFC 9457, archivos y multipart)
 * se transmiten sin cambios; solo se adapta la cabecera Location.
 */
async function reenviar(req: NextRequest, { params }: { params: Promise<{ ruta: string[] }> }) {
  if (!solicitudConfiable(req)) {
    return NextResponse.json(
      { type: 'urn:danyris:problema:sin-permiso', title: 'Solicitud no permitida', status: 403, detail: 'Origen no confiable (protección CSRF).' },
      { status: 403, headers: { 'Content-Type': 'application/problem+json' } },
    );
  }
  const { token, renovados } = await tokenVigente(req);
  if (!token) {
    const r = NextResponse.json(
      { type: 'urn:danyris:problema:no-autenticado', title: 'No autenticado', status: 401, detail: 'La sesión no existe o venció. Inicie sesión nuevamente.' },
      { status: 401, headers: { 'Content-Type': 'application/problem+json' } },
    );
    borrarSesion(r);
    return r;
  }
  const { ruta } = await params;
  const cfg = configuracion();
  const destino = `${cfg.apiUrl}/${ruta.map(encodeURIComponent).join('/')}${req.nextUrl.search}`;
  const cabeceras = new Headers({ Authorization: `Bearer ${token}` });
  for (const h of ['content-type', 'accept', 'x-request-id']) {
    const v = req.headers.get(h);
    if (v) cabeceras.set(h, v);
  }
  const conCuerpo = !['GET', 'HEAD'].includes(req.method);
  let api: Response;
  try {
    api = await fetch(destino, {
      method: req.method,
      headers: cabeceras,
      body: conCuerpo ? req.body : undefined,
      // @ts-expect-error duplex es necesario para reenviar el cuerpo como flujo (multipart)
      duplex: conCuerpo ? 'half' : undefined,
      cache: 'no-store',
      redirect: 'manual',
    });
  } catch {
    return NextResponse.json(
      { type: 'urn:danyris:problema:servicio-no-disponible', title: 'Servicio no disponible', status: 503, detail: 'El API Gateway no está disponible.' },
      { status: 503, headers: { 'Content-Type': 'application/problem+json' } },
    );
  }
  const salida = new Headers();
  for (const h of CABECERAS) {
    const v = api.headers.get(h);
    if (v) salida.set(h, v);
  }
  const location = api.headers.get('location');
  if (location) salida.set('location', location.replace(/^\/api\/v1\//, '/api/bff/'));
  const res = new NextResponse(api.body, { status: api.status, headers: salida });
  if (renovados) guardarTokens(res, renovados);
  if (api.status === 401) borrarSesion(res);
  return res;
}

export { reenviar as GET, reenviar as POST, reenviar as PUT, reenviar as PATCH, reenviar as DELETE };
