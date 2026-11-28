import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { Activo } from '../activos/activo.entity';
import { Cliente } from '../clientes/cliente.entity';
import type { Configuracion } from '../config/configuracion';
import { hoyLima, sumarDias } from '../common/fechas';
import { Garantia } from '../garantias/garantia.entity';
import { Proveedor } from '../proveedores/proveedor.entity';
import { Servicio } from '../servicios/servicio.entity';
import { ACTIVOS_DEMO, CLIENTES_DEMO, PROVEEDORES_DEMO, SERVICIOS_DEMO } from './datos-demo';

const DIAS_MES = 30.4;

/** Carga los datos ficticios de demostración si SEED_DEMO=true y la base está vacía. */
@Injectable()
export class SemillaService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Semilla');

  constructor(
    private readonly ds: DataSource,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    if (!this.config.get<Configuracion>('app')!.semilla.demo) return;
    if ((await this.ds.getRepository(Cliente).count()) > 0) return;
    await this.sembrarDemo();
  }

  async reiniciarDemo() {
    await this.ds.query(
      'TRUNCATE TABLE "garantia", "activo", "servicio", "proveedor", "cliente", "importacion" RESTART IDENTITY CASCADE',
    );
    await this.sembrarDemo();
  }

  async sembrarDemo() {
    const hoy = hoyLima();
    const haceMeses = (m: number) => sumarDias(hoy, -Math.round(m * DIAS_MES));
    const masMeses = (fecha: string, m: number) => sumarDias(fecha, Math.round(m * DIAS_MES));
    let garantias = 0;

    await this.ds.transaction(async (m) => {
      await m.save(CLIENTES_DEMO.map((c) => m.create(Cliente, c)));
      await m.save(PROVEEDORES_DEMO.map((p) => m.create(Proveedor, p)));
      for (const a of ACTIVOS_DEMO) {
        const fechaVenta = haceMeses(a.mesesDesdeVenta);
        const { garantias: gs, mesesDesdeVenta: _m, ...datos } = a;
        await m.save(m.create(Activo, { ...datos, fechaVenta, observaciones: a.observaciones ?? null }));
        for (const [origen, meses, cobertura] of gs) {
          await m.save(
            m.create(Garantia, {
              activoSerie: a.serie,
              servicioCodigo: null,
              origen,
              fechaInicio: fechaVenta,
              fechaFin: masMeses(fechaVenta, meses),
              cobertura,
            }),
          );
          garantias++;
        }
      }
      for (const s of SERVICIOS_DEMO) {
        const fechaInicio = haceMeses(s.inicioMesesAtras);
        const fechaFin = s.finMesesAtras === null ? null : haceMeses(s.finMesesAtras);
        await m.save(
          m.create(Servicio, {
            codigo: s.codigo,
            nombre: s.nombre,
            tipo: s.tipo,
            clienteRuc: s.clienteRuc,
            fechaInicio,
            fechaFin,
            estado: s.estado,
            descripcion: s.descripcion,
          }),
        );
        if (s.garantiaMeses && fechaFin) {
          await m.save(
            m.create(Garantia, {
              activoSerie: null,
              servicioCodigo: s.codigo,
              origen: 'CONTRATO',
              fechaInicio: fechaFin,
              fechaFin: masMeses(fechaFin, s.garantiaMeses),
              cobertura: 'Corrección de defectos del entregable',
            }),
          );
          garantias++;
        }
      }
    });
    this.logger.log(
      `Datos de demostración cargados: ${CLIENTES_DEMO.length} clientes, ${PROVEEDORES_DEMO.length} proveedores, ` +
        `${ACTIVOS_DEMO.length} equipos, ${SERVICIOS_DEMO.length} servicios y ${garantias} garantías.`,
    );
  }
}
