import { randomUUID } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { TIPOS_PROBLEMA, TipoProblema, urnProblema } from './problema';
import { registrar } from './registro';

/** Responde con Problem Details (RFC 9457), el mismo formato de error que usan los servicios. */
export function enviarProblema(req: Request, res: Response, tipo: TipoProblema, detalle: string) {
  const status = TIPOS_PROBLEMA[tipo].status;
  if (res.headersSent) return;
  res
    .status(status)
    .type('application/problem+json')
    .send(
      JSON.stringify({
        type: urnProblema(tipo),
        title: TIPOS_PROBLEMA[tipo].title,
        status,
        detail: detalle,
        instance: req.originalUrl.split('?')[0],
        requestId: (req as any).requestId,
      }),
    );
}

const VALIDO = /^[A-Za-z0-9._:-]{1,100}$/;

/**
 * Identificador de correlación: el gateway lo genera (o reutiliza el del cliente si es válido)
 * y lo propaga a los servicios con la cabecera X-Request-Id. También registra cada solicitud.
 */
export function requestId(req: Request, res: Response, next: NextFunction) {
  const recibido = req.header('x-request-id');
  const id = recibido && VALIDO.test(recibido) ? recibido : randomUUID();
  (req as any).requestId = id;
  req.headers['x-request-id'] = id;
  res.setHeader('X-Request-Id', id);

  const inicio = process.hrtime.bigint();
  res.on('finish', () => {
    if (req.originalUrl === '/health' || req.method === 'OPTIONS') return;
    const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
    registrar({
      nivel: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      componente: 'gateway',
      requestId: id,
      ip: req.ip,
      metodo: req.method,
      ruta: req.originalUrl.split('?')[0],
      estado: res.statusCode,
      duracionMs: Math.round(ms * 10) / 10,
      usuarioId: (req as any).usuario?.sub ?? null,
      destino: (req as any).destino ?? null,
    });
  });
  next();
}
