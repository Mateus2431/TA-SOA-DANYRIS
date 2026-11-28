import { appendFile, mkdirSync } from 'fs';
import { dirname } from 'path';

/**
 * Registro de eventos de seguridad (control 8.15): una línea JSON por evento en la salida estándar y,
 * si LOG_SEGURIDAD_ARCHIVO está definido, también en ese archivo, que Wazuh lee (reglas 100110-100119).
 * Nunca se registran contenidos de archivos, tokens ni contraseñas: solo metadatos del evento.
 */
export type EventoSeguridad = 'malware-detectado' | 'antivirus-no-disponible' | 'integridad-adjunto';

let preparado = false;

export function registrarEventoSeguridad(evento: EventoSeguridad, datos: Record<string, unknown> = {}) {
  const linea = JSON.stringify({
    fecha: new Date().toISOString(),
    nivel: 'warn',
    componente: 'tickets-service',
    evento,
    ...datos,
  });
  console.warn(linea);
  const archivo = process.env.LOG_SEGURIDAD_ARCHIVO;
  if (!archivo) return;
  if (!preparado) {
    mkdirSync(dirname(archivo), { recursive: true });
    preparado = true;
  }
  appendFile(
    archivo,
    linea + '\n',
    (e) => e && console.error(`No se pudo escribir el registro de seguridad: ${e.message}`),
  );
}
