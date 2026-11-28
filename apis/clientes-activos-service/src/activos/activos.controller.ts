import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Roles, Usuario, type UsuarioActual } from '../auth/usuario-actual';
import { ActivoActualizarDto, ActivoCrearDto, FechaConsultaDto, FiltroActivosDto } from '../common/dtos';
import { CodigoPipe } from '../common/validacion';
import { FiltroGarantiasDto, GarantiasService } from '../garantias/garantias.service';
import { PaginacionDto } from '../common/paginacion.dto';
import { ActivosService } from './activos.service';

@Controller({ path: 'activos', version: '1' })
export class ActivosController {
  constructor(
    private readonly servicio: ActivosService,
    private readonly garantias: GarantiasService,
  ) {}

  @Get()
  listar(@Usuario() u: UsuarioActual, @Query() f: FiltroActivosDto) {
    return this.servicio.listar(u, f);
  }

  @Post()
  @Roles('super-admi')
  async crear(@Body() dto: ActivoCrearDto, @Res({ passthrough: true }) res: Response) {
    const a = await this.servicio.crear(dto);
    res.location(`/api/v1/activos/${encodeURIComponent(a.serie)}`);
    return a;
  }

  @Get(':serie')
  obtener(@Param('serie', CodigoPipe) serie: string, @Usuario() u: UsuarioActual) {
    return this.servicio.obtener(serie, u);
  }

  @Patch(':serie')
  @Roles('super-admi')
  actualizar(@Param('serie', CodigoPipe) serie: string, @Body() dto: ActivoActualizarDto, @Usuario() u: UsuarioActual) {
    return this.servicio.actualizar(serie, dto, u);
  }

  @Delete(':serie')
  @Roles('super-admi')
  @HttpCode(204)
  async eliminar(@Param('serie', CodigoPipe) serie: string, @Usuario() u: UsuarioActual) {
    await this.servicio.eliminar(serie, u);
  }

  /** Relación Activo → Garantía: todas las garantías registradas del equipo (paginadas). */
  @Get(':serie/garantias')
  async listaGarantias(
    @Param('serie', CodigoPipe) serie: string,
    @Query() p: PaginacionDto,
    @Usuario() u: UsuarioActual,
  ) {
    await this.servicio.buscar(serie, u);
    return this.garantias.listar(
      u,
      Object.assign(new FiltroGarantiasDto(), { page: p.page, limit: p.limit, activoSerie: serie }),
    );
  }

  /** RF-11: ¿el equipo está en garantía a la fecha indicada? (subrecurso calculado, singular) */
  @Get(':serie/garantia')
  async garantia(@Param('serie', CodigoPipe) serie: string, @Query() q: FechaConsultaDto, @Usuario() u: UsuarioActual) {
    await this.servicio.buscar(serie, u);
    return this.garantias.consultar('ACTIVO', serie, q.fecha);
  }
}
