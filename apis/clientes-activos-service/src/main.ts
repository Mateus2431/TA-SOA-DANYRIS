import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { asegurarBaseDatos } from './common/base-datos';
import { publicarContrato } from './common/documentacion';
import configuracion from './config/configuracion';
import { configurarApp } from './configurar-app';
import { esquema, opcionesTls } from './common/tls';

async function bootstrap() {
  await asegurarBaseDatos(configuracion().app.baseDatos);
  const httpsOptions = opcionesTls();
  const app = await NestFactory.create(AppModule, { httpsOptions });
  const cfg = configurarApp(app);
  publicarContrato(app, 'clientes-activos-service.v1.yaml');
  await app.listen(cfg.puerto, '0.0.0.0');
  new Logger('Arranque').log(
    `Servicio de Clientes y Activos en ${esquema(httpsOptions)}://localhost:${cfg.puerto}/api/v1  ·  Contrato: ${esquema(httpsOptions)}://localhost:${cfg.puerto}/docs`,
  );
}

void bootstrap();
