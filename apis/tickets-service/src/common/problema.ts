import { HttpException } from '@nestjs/common';

/**
 * Catálogo de tipos de problema (RFC 9457). El `type` de cada error se expresa como URN
 * para que el consumidor pueda reaccionar por tipo y no por el texto del mensaje.
 */
export const TIPOS_PROBLEMA = {
  validacion: { status: 400, title: 'Datos de entrada inválidos' },
  'json-malformado': { status: 400, title: 'Cuerpo de la solicitud mal formado' },
  'no-autenticado': { status: 401, title: 'No autenticado' },
  'sin-permiso': { status: 403, title: 'Sin permiso para esta operación' },
  'no-encontrado': { status: 404, title: 'Recurso no encontrado' },
  'metodo-no-permitido': { status: 405, title: 'Método no permitido' },
  conflicto: { status: 409, title: 'Conflicto con el estado actual del recurso' },
  'transicion-invalida': { status: 409, title: 'Transición de estado no permitida' },
  'recurso-duplicado': { status: 409, title: 'El recurso ya existe' },
  'archivo-muy-grande': { status: 413, title: 'Archivo demasiado grande' },
  'tipo-no-soportado': { status: 415, title: 'Tipo de contenido no soportado' },
  'no-procesable': { status: 422, title: 'Datos inconsistentes o referencias inexistentes' },
  'archivo-malicioso': { status: 422, title: 'El archivo contiene malware' },
  'limite-excedido': { status: 429, title: 'Demasiadas solicitudes' },
  'error-interno': { status: 500, title: 'Error interno del servidor' },
  'servicio-no-disponible': { status: 503, title: 'Servicio no disponible' },
} as const;

export type TipoProblema = keyof typeof TIPOS_PROBLEMA;

export interface ErrorCampo {
  campo: string;
  mensaje: string;
}

export const urnProblema = (tipo: TipoProblema) => `urn:danyris:problema:${tipo}`;

/** Excepción de dominio que el filtro global convierte en `application/problem+json`. */
export class ProblemaException extends HttpException {
  constructor(
    public readonly tipo: TipoProblema,
    public readonly detalle?: string,
    public readonly errores?: ErrorCampo[],
  ) {
    super(detalle ?? TIPOS_PROBLEMA[tipo].title, TIPOS_PROBLEMA[tipo].status);
  }
}

/** Atajos legibles para los casos más usados. */
export const Problemas = {
  noEncontrado: (detalle: string) => new ProblemaException('no-encontrado', detalle),
  sinPermiso: (detalle: string) => new ProblemaException('sin-permiso', detalle),
  conflicto: (detalle: string) => new ProblemaException('conflicto', detalle),
  transicionInvalida: (detalle: string) => new ProblemaException('transicion-invalida', detalle),
  duplicado: (detalle: string) => new ProblemaException('recurso-duplicado', detalle),
  noProcesable: (detalle: string, errores?: ErrorCampo[]) => new ProblemaException('no-procesable', detalle, errores),
  validacion: (detalle: string, errores?: ErrorCampo[]) => new ProblemaException('validacion', detalle, errores),
  noAutenticado: (detalle: string) => new ProblemaException('no-autenticado', detalle),
  servicioNoDisponible: (detalle: string) => new ProblemaException('servicio-no-disponible', detalle),
};
