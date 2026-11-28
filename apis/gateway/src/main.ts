import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { esquema, opcionesTls, redirigirAHttps } from './common/tls';
import { cargarConfiguracion } from './configuracion';
import { configurarGateway } from './configurar-gateway';

async function bootstrap() {
  const cfg = cargarConfiguracion();
  const httpsOptions = opcionesTls();
  // Sin body-parser: el gateway reenvía el cuerpo tal cual (JSON o multipart) a cada servicio.
  const app = await NestFactory.create(AppModule, { bodyParser: false, httpsOptions });
  configurarGateway(app, cfg, Boolean(httpsOptions));
  await app.listen(cfg.puerto, '0.0.0.0');
  const log = new Logger('Gateway');
  const base = `${esquema(httpsOptions)}://localhost:${cfg.puerto}`;
  log.log(`API Gateway en ${base}/api/v1  ·  Documentación: ${base}/docs`);
  // Punto de entrada público: el puerto HTTP solo redirige a HTTPS (apartado 7.8.1).
  if (httpsOptions && cfg.puertoRedireccion) {
    redirigirAHttps(cfg.puertoRedireccion, cfg.puerto);
    log.log(`  http://localhost:${cfg.puertoRedireccion} → redirige a HTTPS`);
  }
  for (const s of cfg.servicios) log.log(`  ${s.recursos.map((r) => `/${r}`).join(', ')} → ${s.url}`);
}

void bootstrap();
