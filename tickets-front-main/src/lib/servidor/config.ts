import 'server-only';
import { readFileSync } from 'fs';

/** Lee VARIABLE_FILE (secreto de Docker montado como archivo) o VARIABLE. */
function secreto(nombre: string): string | undefined {
  const archivo = process.env[`${nombre}_FILE`];
  if (archivo) return readFileSync(archivo, 'utf8').trim();
  return process.env[nombre] || undefined;
}

const sinBarra = (u: string) => u.replace(/\/+$/, '');

/**
 * Configuración del servidor del consumidor web (patrón Backend-for-Frontend). Nada de esto llega al
 * navegador: no son variables NEXT_PUBLIC_ (control 7.11.2).
 */
export function configuracion() {
  const emisor = sinBarra(process.env.OIDC_ISSUER ?? 'http://localhost:8080/realms/danyris');
  const appUrl = sinBarra(process.env.APP_URL ?? 'http://localhost:4000');
  const sesion = secreto('SESSION_SECRET');
  if (!sesion || sesion.length < 32) {
    throw new Error('SESSION_SECRET es obligatorio (mínimo 32 caracteres): protege las cookies de sesión.');
  }
  return {
    /** URL pública del realm (la que ve el navegador y la que figura como emisor del token). */
    emisor,
    /** URL del realm desde el servidor (en Docker, la red interna). */
    emisorInterno: sinBarra(process.env.OIDC_INTERNAL_ISSUER ?? emisor),
    clienteId: process.env.OIDC_CLIENT_ID ?? 'danyris-web',
    clienteSecreto: secreto('OIDC_CLIENT_SECRET') ?? '',
    appUrl,
    /** API Gateway (en Docker, la red interna). */
    apiUrl: sinBarra(process.env.API_URL ?? 'http://localhost:3000/api/v1'),
    secretoSesion: sesion,
    cookiesSeguras: appUrl.startsWith('https://'),
  };
}
