import { INestApplication, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuracion } from './config/configuracion';
import { RequestIdMiddleware } from './common/request-id.middleware';
import { crearPipeValidacion } from './common/validacion';

/**
 * Configuración HTTP común (la usan main.ts y las pruebas e2e):
 * - prefijo /api y versionamiento por URI → /api/v1/...
 * - /health fuera del prefijo y sin versión
 * - X-Request-Id y registro estructurado en cada solicitud
 * - validación global de entradas
 */
export function configurarApp(app: INestApplication) {
  const cfg = app.get(ConfigService).get<Configuracion>('app')!;
  const requestId = new RequestIdMiddleware();
  app.use((req: any, res: any, next: any) => requestId.use(req, res, next));
  app.setGlobalPrefix('api', { exclude: ['health'] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(crearPipeValidacion());
  app.enableCors({
    origin: cfg.cors,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Accept', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Location', 'Content-Disposition'],
  });
  app.enableShutdownHooks();
  return cfg;
}
