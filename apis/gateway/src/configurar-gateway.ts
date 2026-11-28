import type { INestApplication } from '@nestjs/common';
import type { Express } from 'express';
import helmet from 'helmet';
import { requestId } from './common/http';
import type { ConfigGateway } from './configuracion';
import { montarDocumentacion } from './docs/documentacion';
import { enrutador } from './proxy/enrutamiento';
import { autenticacion, limitadores } from './proxy/seguridad';

/**
 * Cadena de procesamiento de cada solicitud (apartado 3.9 del informe):
 *   1. Identificación (X-Request-Id)  2. Autenticación (JWT)  3. Límite de uso (100/min)
 *   4. Enrutamiento al servicio dueño del recurso. La validación y la autorización por rol/empresa
 *   las hace cada servicio, que es quien conoce sus reglas.
 */
export function configurarGateway(app: INestApplication, cfg: ConfigGateway, conTls = false) {
  const express = app.getHttpAdapter().getInstance() as Express;
  express.set('trust proxy', 'loopback');
  express.disable('x-powered-by');

  app.enableCors({
    origin: cfg.cors,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Accept', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Location', 'Content-Disposition', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
    maxAge: 600,
  });
  app.use(requestId);
  montarDocumentacion(express, cfg);
  // HSTS: el navegador solo vuelve a usar HTTPS durante un año (se envía solo sobre TLS, RFC 6797).
  app.use(
    helmet({
      contentSecurityPolicy: false,
      strictTransportSecurity: conTls ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    }),
  );

  const { general } = limitadores(cfg);
  app.use('/api', autenticacion(cfg), general, enrutador(cfg));
}
