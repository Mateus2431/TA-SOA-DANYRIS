import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { enviarProblema } from './http';

/** Errores del propio gateway en formato RFC 9457. */
@Catch()
export class FiltroGateway implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<Request>();
    const res = host.switchToHttp().getResponse<Response>();
    const status = e instanceof HttpException ? e.getStatus() : 500;
    if (status === 404) return enviarProblema(req, res, 'no-encontrado', 'La ruta solicitada no existe.');
    console.error(
      JSON.stringify({
        nivel: 'error',
        componente: 'gateway',
        requestId: (req as any).requestId,
        mensaje: (e as Error)?.message,
      }),
    );
    enviarProblema(req, res, 'error-interno', 'Ocurrió un error inesperado en el gateway.');
  }
}
