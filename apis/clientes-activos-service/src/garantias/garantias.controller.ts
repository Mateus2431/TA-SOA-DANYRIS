import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Roles, Usuario, type UsuarioActual } from '../auth/usuario-actual';
import { GarantiaActualizarDto, GarantiaCrearDto } from '../common/dtos';
import { IdPipe } from '../common/validacion';
import { FiltroGarantiasDto, GarantiasService } from './garantias.service';

@Controller({ path: 'garantias', version: '1' })
export class GarantiasController {
  constructor(private readonly servicio: GarantiasService) {}

  @Get()
  listar(@Usuario() u: UsuarioActual, @Query() f: FiltroGarantiasDto) {
    return this.servicio.listar(u, f);
  }

  @Post()
  @Roles('super-admi')
  async crear(@Body() dto: GarantiaCrearDto, @Res({ passthrough: true }) res: Response) {
    const g = await this.servicio.crear(dto);
    res.location(`/api/v1/garantias/${g.id}`);
    return g;
  }

  @Get(':garantiaId')
  obtener(@Param('garantiaId', IdPipe) id: number, @Usuario() u: UsuarioActual) {
    return this.servicio.obtener(id, u);
  }

  @Patch(':garantiaId')
  @Roles('super-admi')
  actualizar(@Param('garantiaId', IdPipe) id: number, @Body() dto: GarantiaActualizarDto, @Usuario() u: UsuarioActual) {
    return this.servicio.actualizar(id, dto, u);
  }

  @Delete(':garantiaId')
  @Roles('super-admi')
  @HttpCode(204)
  async eliminar(@Param('garantiaId', IdPipe) id: number, @Usuario() u: UsuarioActual) {
    await this.servicio.eliminar(id, u);
  }
}
