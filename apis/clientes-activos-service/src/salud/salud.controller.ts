import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { HealthCheck, HealthCheckService, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { Publico } from '../auth/usuario-actual';
import { SinEnvoltura } from '../common/respuesta';

/** Verificación de salud (RF-19): pública, sin versión y fuera del prefijo /api. */
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class SaludController {
  constructor(
    private readonly salud: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
  ) {}

  @Get()
  @Publico()
  @SinEnvoltura()
  @HealthCheck()
  verificar() {
    return this.salud.check([() => this.db.pingCheck('baseDatos', { timeout: 1500 })]);
  }
}
