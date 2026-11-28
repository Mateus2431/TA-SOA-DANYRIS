import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Roles, Usuario, type UsuarioActual } from '../auth/usuario-actual';
import { FiltroTextoDto, ProveedorActualizarDto, ProveedorCrearDto } from '../common/dtos';
import { PaginacionDto } from '../common/paginacion.dto';
import { RucPipe } from '../common/validacion';
import { ProveedoresService } from './proveedores.service';

@Controller({ path: 'proveedores', version: '1' })
export class ProveedoresController {
  constructor(private readonly servicio: ProveedoresService) {}

  @Get()
  listar(@Usuario() u: UsuarioActual, @Query() f: FiltroTextoDto) {
    return this.servicio.listar(u, f);
  }

  @Post()
  @Roles('super-admi')
  async crear(@Body() dto: ProveedorCrearDto, @Res({ passthrough: true }) res: Response) {
    const p = await this.servicio.crear(dto);
    res.location(`/api/v1/proveedores/${p.ruc}`);
    return p;
  }

  @Get(':ruc')
  obtener(@Param('ruc', RucPipe) ruc: string, @Usuario() u: UsuarioActual) {
    return this.servicio.obtener(ruc, u);
  }

  /** Relación Proveedor → Activo: equipos suministrados por el proveedor (limitados al RUC del usuario). */
  @Get(':ruc/activos')
  activos(@Param('ruc', RucPipe) ruc: string, @Usuario() u: UsuarioActual, @Query() p: PaginacionDto) {
    return this.servicio.activosDe(ruc, u, p);
  }

  @Patch(':ruc')
  @Roles('super-admi')
  actualizar(@Param('ruc', RucPipe) ruc: string, @Body() dto: ProveedorActualizarDto, @Usuario() u: UsuarioActual) {
    return this.servicio.actualizar(ruc, dto, u);
  }

  @Delete(':ruc')
  @Roles('super-admi')
  @HttpCode(204)
  async eliminar(@Param('ruc', RucPipe) ruc: string, @Usuario() u: UsuarioActual) {
    await this.servicio.eliminar(ruc, u);
  }
}
