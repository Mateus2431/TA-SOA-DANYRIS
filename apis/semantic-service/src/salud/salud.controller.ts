import { Controller, Get, HttpStatus, Res, VERSION_NEUTRAL } from '@nestjs/common';
import type { Response } from 'express';
import { Publico } from '../auth/usuario-actual';
import { SinEnvoltura } from '../common/respuesta';
import { SparqlClient } from '../sparql/sparql.client';

/** Salud (RF-19): disponibilidad del almacén RDF y estado del interruptor de circuito. */
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class SaludController {
  constructor(private readonly sparql: SparqlClient) {}

  @Get()
  @Publico()
  @SinEnvoltura()
  async verificar(@Res() res: Response) {
    const p = await this.sparql.ping();
    const detalle = {
      almacenRdf: { status: p.ok ? 'up' : 'down', latenciaMs: p.latenciaMs },
      circuito: { estado: this.sparql.circuito.estado, ultimaFalla: this.sparql.circuito.ultimaFalla ?? null },
    };
    res
      .status(p.ok ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
      .json({ status: p.ok ? 'ok' : 'error', details: detalle });
  }
}
