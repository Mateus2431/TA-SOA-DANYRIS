import type { Estado } from './ticket.entity';

/**
 * Máquina de estados del ticket (RF-05), con los estados que ya usa el sistema.
 *
 *   no iniciado ──(asignación)──▶ asignado ──▶ en proceso ──▶ resuelto ──(conformidad)──▶ completado
 *                                                 ▲              │
 *                                                 └─(reapertura)─┘
 *
 * Dos transiciones no se hacen con PATCH /tickets/{id}/estado, sino con su propio subrecurso:
 * - `no iniciado → asignado`: PATCH /tickets/{id}/asignacion (administrador).
 * - `resuelto → completado`: PUT /tickets/{id}/conformidad con conforme=true (creador o solicitante).
 *   Es una sola operación: la conformidad positiva cierra el ticket; nadie más lo completa.
 *   Con conforme=false el ticket vuelve a "en proceso".
 */
export const TRANSICIONES_MANUALES: Record<Estado, readonly Estado[]> = {
  'no iniciado': [],
  asignado: ['en proceso'],
  'en proceso': ['resuelto'],
  resuelto: ['en proceso'],
  completado: [],
};

export type ResultadoTransicion = { permitida: true } | { permitida: false; motivo: string };

export function evaluarTransicion(desde: Estado, hacia: Estado): ResultadoTransicion {
  if (desde === hacia) {
    return { permitida: false, motivo: `El ticket ya se encuentra en estado "${hacia}".` };
  }
  if (desde === 'completado') {
    return { permitida: false, motivo: 'El ticket está completado; ya no admite cambios de estado.' };
  }
  if (hacia === 'asignado') {
    return {
      permitida: false,
      motivo: 'El estado "asignado" se obtiene asignando un agente (PATCH /tickets/{id}/asignacion).',
    };
  }
  if (hacia === 'completado') {
    return {
      permitida: false,
      motivo:
        desde === 'resuelto'
          ? 'El ticket se completa cuando el solicitante registra su conformidad (PUT /tickets/{id}/conformidad con conforme=true).'
          : `No se puede pasar de "${desde}" a "completado". Primero debe resolverse y luego el solicitante registra su conformidad.`,
    };
  }
  if (!TRANSICIONES_MANUALES[desde].includes(hacia)) {
    const opciones = TRANSICIONES_MANUALES[desde];
    return {
      permitida: false,
      motivo:
        `No se puede pasar de "${desde}" a "${hacia}".` +
        (opciones.length ? ` Desde "${desde}" solo se permite: ${opciones.map((o) => `"${o}"`).join(', ')}.` : ''),
    };
  }
  return { permitida: true };
}

/** Estados en los que el ticket admite reasignación de agente. */
export const ESTADOS_ASIGNABLES: readonly Estado[] = ['no iniciado', 'asignado', 'en proceso'];
