import { INestApplication, Logger } from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';
import { existsSync, readFileSync } from 'fs';
import * as yaml from 'js-yaml';
import { resolve } from 'path';

/**
 * Publica el contrato OpenAPI 3.1 (diseñado primero, "contract-first") en Swagger UI.
 * El archivo YAML de /contracts es la única fuente de verdad del contrato;
 * las pruebas de contrato verifican que la implementación lo cumpla.
 *   GET /docs        → Swagger UI
 *   GET /docs-json   → contrato en JSON
 *   GET /docs-yaml   → contrato en YAML
 */
export function publicarContrato(app: INestApplication, archivo: string) {
  const candidatos = [
    process.env.CONTRATO_OPENAPI,
    resolve(process.cwd(), 'contracts', archivo),
    resolve(process.cwd(), '..', 'contracts', archivo),
  ].filter((r): r is string => !!r);
  const ruta = candidatos.find((r) => existsSync(r));
  if (!ruta) {
    new Logger('Documentacion').warn(`No se encontró el contrato ${archivo}; /docs no estará disponible.`);
    return;
  }
  const documento = yaml.load(readFileSync(ruta, 'utf8')) as any;
  SwaggerModule.setup('docs', app, documento, {
    customSiteTitle: documento.info?.title,
    swaggerOptions: { persistAuthorization: true, displayRequestDuration: true },
  });
}

export function cargarContrato(archivo: string) {
  const ruta = [resolve(process.cwd(), 'contracts', archivo), resolve(process.cwd(), '..', 'contracts', archivo)].find(
    (r) => existsSync(r),
  );
  return ruta ? (yaml.load(readFileSync(ruta, 'utf8')) as any) : null;
}
