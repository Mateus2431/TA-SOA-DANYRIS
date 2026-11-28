import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';
import { ErrorCampo, ProblemaException, TIPOS_PROBLEMA, TipoProblema, urnProblema } from './problema';

const TIPO_POR_ESTADO: Record<number, TipoProblema> = {
  400: 'validacion',
  401: 'no-autenticado',
  403: 'sin-permiso',
  404: 'no-encontrado',
  405: 'metodo-no-permitido',
  409: 'conflicto',
  413: 'archivo-muy-grande',
  415: 'tipo-no-soportado',
  422: 'no-procesable',
  429: 'limite-excedido',
  503: 'servicio-no-disponible',
};

/**
 * Filtro global: toda excepción sale como Problem Details (RFC 9457).
 * Nunca expone trazas ni mensajes internos de la base de datos (RNF-03, 8.6).
 */
@Catch()
export class FiltroProblemas implements ExceptionFilter {
  private readonly logger = new Logger('Errores');

  catch(excepcion: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const requestId = (req as any).requestId as string | undefined;

    let tipo: TipoProblema = 'error-interno';
    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let detalle: string | undefined;
    let errores: ErrorCampo[] | undefined;

    if (excepcion instanceof ProblemaException) {
      tipo = excepcion.tipo;
      status = excepcion.getStatus();
      detalle = excepcion.detalle;
      errores = excepcion.errores;
    } else if (excepcion instanceof HttpException) {
      status = excepcion.getStatus();
      tipo = TIPO_POR_ESTADO[status] ?? (status >= 500 ? 'error-interno' : 'validacion');
      detalle = this.mensajeDe(excepcion, status);
      if (excepcion.name === 'BadRequestException' && /JSON/i.test(String(detalle))) {
        tipo = 'json-malformado';
        detalle = 'El cuerpo de la solicitud no es un JSON válido.';
      }
    } else if (excepcion instanceof QueryFailedError) {
      const codigo = (excepcion as any).driverError?.code as string | undefined;
      if (codigo === '23505') {
        tipo = 'recurso-duplicado';
        status = 409;
        detalle = 'Ya existe un registro con esos datos únicos.';
      } else if (codigo === '23503') {
        tipo = 'conflicto';
        status = 409;
        detalle = 'El recurso tiene registros asociados y no puede eliminarse.';
      } else if (codigo === 'P0001' && /DANYRIS-AUDITORIA/.test((excepcion as Error).message)) {
        tipo = 'conflicto';
        status = 409;
        detalle = 'El historial de auditoría es inmutable: sus registros no se modifican ni se eliminan.';
      } else if (codigo === '22P02' || codigo === '22007' || codigo === '22008') {
        tipo = 'validacion';
        status = 400;
        detalle = 'Algún valor tiene un formato inválido.';
      } else {
        this.logger.error({ requestId, mensaje: (excepcion as Error).message });
      }
    } else {
      this.logger.error({
        requestId,
        mensaje: (excepcion as Error)?.message,
        traza: (excepcion as Error)?.stack,
      });
    }

    if (status >= 500 && tipo === 'error-interno') {
      detalle = 'Ocurrió un error inesperado. Use el requestId para rastrearlo en los registros.';
    }

    const cuerpo: Record<string, unknown> = {
      type: urnProblema(tipo),
      title: TIPOS_PROBLEMA[tipo].title,
      status,
      detail: detalle ?? TIPOS_PROBLEMA[tipo].title,
      instance: req.originalUrl?.split('?')[0],
      requestId,
    };
    if (errores?.length) cuerpo.errors = errores;

    if (status === 429 && !res.getHeader('Retry-After')) res.setHeader('Retry-After', '60');
    res.status(status).type('application/problem+json').send(JSON.stringify(cuerpo));
  }

  private mensajeDe(excepcion: HttpException, status: number): string {
    const r = excepcion.getResponse() as any;
    const msg = typeof r === 'string' ? r : Array.isArray(r?.message) ? r.message.join('; ') : r?.message;
    if (status === 404 && /^Cannot (GET|POST|PUT|PATCH|DELETE)/.test(String(msg))) {
      return 'La ruta solicitada no existe en esta versión de la API.';
    }
    if (status === 413) return 'El archivo supera el tamaño máximo permitido (5 MB).';
    if (/Unexpected field/i.test(String(msg))) {
      return 'Se enviaron más archivos de los permitidos o con un nombre de campo inválido.';
    }
    if (/Too many files/i.test(String(msg))) return 'Se permiten como máximo 3 archivos.';
    return msg ?? excepcion.message;
  }
}
