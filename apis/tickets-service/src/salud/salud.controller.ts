import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { HealthCheck, HealthCheckService, HealthIndicatorService, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { PoliticasRls } from '../common/rls';
import { Publico } from '../auth/usuario-actual';
import { SinEnvoltura } from '../common/respuesta';

/** Verificación de salud (RF-19): pública, sin versión y fuera del prefijo /api. */
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class SaludController {
  constructor(
    private readonly salud: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    private readonly indicador: HealthIndicatorService,
    private readonly rls: PoliticasRls,
  ) {}

  @Get()
  @Publico()
  @SinEnvoltura()
  @HealthCheck()
  verificar() {
    return this.salud.check([
      () => this.db.pingCheck('baseDatos', { timeout: 1500 }),
      // Informativo: indica si el aislamiento por filas está surtiendo efecto con la cuenta usada.
      () =>
        this.indicador
          .check('aislamientoFilas')
          .up({ rls: this.rls.estado.activo ? 'activo' : 'sin-efecto', ...this.rls.estado }),
    ]);
  }
}
