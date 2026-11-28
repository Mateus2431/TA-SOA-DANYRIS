import { appendFile, mkdirSync } from 'fs';
import { dirname } from 'path';

let preparado = false;

/**
 * Registro de accesos del gateway (control 8.15): una línea JSON por solicitud en la salida estándar y,
 * si LOG_ARCHIVO está definido, también en ese archivo, que Wazuh lee y analiza con las reglas
 * 100100-100109 (401/403 repetidos, ráfagas que llegan al límite 429, integridad de adjuntos 409).
 * No contiene tokens, cuerpos ni parámetros de consulta.
 */
export function registrar(entrada: Record<string, unknown>) {
  const linea = JSON.stringify({ fecha: new Date().toISOString(), ...entrada });
  console.log(linea);
  const archivo = process.env.LOG_ARCHIVO;
  if (!archivo) return;
  if (!preparado) {
    mkdirSync(dirname(archivo), { recursive: true });
    preparado = true;
  }
  appendFile(
    archivo,
    linea + '\n',
    (e) => e && console.error(`No se pudo escribir el registro de accesos: ${e.message}`),
  );
}
