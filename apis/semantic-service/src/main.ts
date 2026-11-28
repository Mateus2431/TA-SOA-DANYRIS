import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { publicarContrato } from './common/documentacion';
import { esquema, opcionesTls } from './common/tls';
import { configurarApp } from './configurar-app';

async function bootstrap() {
  const httpsOptions = opcionesTls();
  const app = await NestFactory.create(AppModule, { httpsOptions });
  const cfg = configurarApp(app);
  publicarContrato(app, 'semantic-service.v1.yaml');
  await app.listen(cfg.puerto, '0.0.0.0');
  new Logger('Arranque').log(
    `Servicio Semántico en ${esquema(httpsOptions)}://localhost:${cfg.puerto}/api/v1/semantica  ·  SPARQL: ${cfg.sparql.url}`,
  );
}

void bootstrap();
