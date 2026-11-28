import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { NextFunction, Request, Response } from 'express';

const VALIDO = /^[A-Za-z0-9._:-]{1,100}$/;

/**
 * Asigna a cada solicitud un identificador de correlación (X-Request-Id).
 * Si viene del API Gateway se reutiliza; si no, se genera. Además registra cada
 * solicitud en formato estructurado (JSON) sin datos sensibles (RNF-05).
 */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, res: Response, next: NextFunction) {
    const recibido = req.header('x-request-id');
    const requestId = recibido && VALIDO.test(recibido) ? recibido : randomUUID();
    (req as any).requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    const inicio = process.hrtime.bigint();
    res.on('finish', () => {
      if (req.originalUrl === '/health') return;
      const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
      this.logger.log(
        JSON.stringify({
          requestId,
          metodo: req.method,
          ruta: req.originalUrl.split('?')[0],
          estado: res.statusCode,
          duracionMs: Math.round(ms * 10) / 10,
          usuarioId: (req as any).user?.id ?? null,
        }),
      );
    });
    next();
  }
}
