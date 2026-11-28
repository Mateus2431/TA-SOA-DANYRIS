import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Roles, Usuario, type UsuarioActual } from '../auth/usuario-actual';
import { FechaConsultaDto, FiltroServiciosDto, ServicioActualizarDto, ServicioCrearDto } from '../common/dtos';
import { CodigoPipe } from '../common/validacion';
import { FiltroGarantiasDto, GarantiasService } from '../garantias/garantias.service';
import { PaginacionDto } from '../common/paginacion.dto';
import { ServiciosService } from './servicios.service';

@Controller({ path: 'servicios', version: '1' })
export class ServiciosController {
  constructor(
    private readonly servicio: ServiciosService,
    private readonly garantias: GarantiasService,
  ) {}

  @Get()
  listar(@Usuario() u: UsuarioActual, @Query() f: FiltroServiciosDto) {
    return this.servicio.listar(u, f);
  }

  @Post()
  @Roles('super-admi')
  async crear(@Body() dto: ServicioCrearDto, @Res({ passthrough: true }) res: Response) {
    const s = await this.servicio.crear(dto);
    res.location(`/api/v1/servicios/${encodeURIComponent(s.codigo)}`);
    return s;
  }

  @Get(':codigo')
  obtener(@Param('codigo', CodigoPipe) codigo: string, @Usuario() u: UsuarioActual) {
    return this.servicio.obtener(codigo, u);
  }

  @Patch(':codigo')
  @Roles('super-admi')
  actualizar(
    @Param('codigo', CodigoPipe) codigo: string,
    @Body() dto: ServicioActualizarDto,
    @Usuario() u: UsuarioActual,
  ) {
    return this.servicio.actualizar(codigo, dto, u);
  }

  @Delete(':codigo')
  @Roles('super-admi')
  @HttpCode(204)
  async eliminar(@Param('codigo', CodigoPipe) codigo: string, @Usuario() u: UsuarioActual) {
    await this.servicio.eliminar(codigo, u);
  }

  /** Relación Servicio → Garantía: todas las garantías registradas del servicio (paginadas). */
  @Get(':codigo/garantias')
  async listaGarantias(
    @Param('codigo', CodigoPipe) codigo: string,
    @Query() p: PaginacionDto,
    @Usuario() u: UsuarioActual,
  ) {
    await this.servicio.buscar(codigo, u);
    return this.garantias.listar(
      u,
      Object.assign(new FiltroGarantiasDto(), { page: p.page, limit: p.limit, servicioCodigo: codigo }),
    );
  }

  @Get(':codigo/garantia')
  async garantia(
    @Param('codigo', CodigoPipe) codigo: string,
    @Query() q: FechaConsultaDto,
    @Usuario() u: UsuarioActual,
  ) {
    await this.servicio.buscar(codigo, u);
    return this.garantias.consultar('SERVICIO', codigo, q.fecha);
  }
}
