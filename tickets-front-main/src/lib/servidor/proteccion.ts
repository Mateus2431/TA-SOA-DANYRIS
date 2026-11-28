import 'server-only';
import type { NextRequest } from 'next/server';
import { configuracion } from './config';

/**
 * Protección contra falsificación de solicitudes (CSRF, RS-07). Además de SameSite=Strict en las cookies,
 * toda solicitud que modifica datos debe venir del propio sitio: cabecera Origin igual a APP_URL (si el
 * navegador la envía) y la cabecera X-Requested-With que solo puede poner el JavaScript del sitio.
 */
export function solicitudConfiable(req: NextRequest) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  const origen = req.headers.get('origin');
  if (origen && origen !== new URL(configuracion().appUrl).origin) return false;
  return req.headers.get('x-requested-with') === 'danyris-web';
}
