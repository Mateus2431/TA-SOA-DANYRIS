import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
  StreamableFile,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map, Observable } from 'rxjs';

/** Resultado paginado: el interceptor lo convierte en `{ data: [...], meta: { page, limit, total, totalPages } }`. */
export class Paginado<T> {
  constructor(
    public readonly items: T[],
    public readonly total: number,
    public readonly page: number,
    public readonly limit: number,
    public readonly advertencias: string[] = [],
  ) {}
}

/** Resultado con avisos no bloqueantes (degradación controlada). */
export class ConAdvertencias<T> {
  constructor(
    public readonly data: T,
    public readonly advertencias: string[],
  ) {}
}

export const SIN_ENVOLTURA = 'sinEnvoltura';
/** Excluye una ruta de la envoltura `data`/`meta` (por ejemplo, el health check). */
export const SinEnvoltura = () => SetMetadata(SIN_ENVOLTURA, true);

/**
 * Da a todas las respuestas exitosas la estructura común del contrato:
 * `data` con la información solicitada y `meta` con información de apoyo.
 */
@Injectable()
export class InterceptorRespuesta implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const omitir = this.reflector.getAllAndOverride<boolean>(SIN_ENVOLTURA, [ctx.getHandler(), ctx.getClass()]);
    const req = ctx.switchToHttp().getRequest();
    const requestId: string = req.requestId;

    return next.handle().pipe(
      map((valor) => {
        if (omitir || valor instanceof StreamableFile || valor === undefined) return valor;

        if (valor instanceof Paginado) {
          const meta: Record<string, unknown> = {
            requestId,
            page: valor.page,
            limit: valor.limit,
            total: valor.total,
            totalPages: Math.ceil(valor.total / valor.limit),
          };
          if (valor.advertencias.length) meta.advertencias = valor.advertencias;
          return { data: valor.items, meta };
        }

        if (valor instanceof ConAdvertencias) {
          const meta: Record<string, unknown> = { requestId };
          if (valor.advertencias.length) meta.advertencias = valor.advertencias;
          return { data: valor.data, meta };
        }

        return { data: valor, meta: { requestId } };
      }),
    );
  }
}
