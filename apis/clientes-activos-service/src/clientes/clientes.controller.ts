import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Roles, Usuario, type UsuarioActual } from '../auth/usuario-actual';
import { ClienteActualizarDto, ClienteCrearDto, FiltroTextoDto } from '../common/dtos';
import { PaginacionDto } from '../common/paginacion.dto';
import { RucPipe } from '../common/validacion';
import { ClientesService } from './clientes.service';

@Controller({ path: 'clientes', version: '1' })
export class ClientesController {
  constructor(private readonly servicio: ClientesService) {}

  @Get()
  listar(@Usuario() u: UsuarioActual, @Query() f: FiltroTextoDto) {
    return this.servicio.listar(u, f);
  }

  @Post()
  @Roles('super-admi')
  async crear(@Body() dto: ClienteCrearDto, @Res({ passthrough: true }) res: Response) {
    const c = await this.servicio.crear(dto);
    res.location(`/api/v1/clientes/${c.ruc}`);
    return c;
  }

  @Get(':ruc')
  obtener(@Param('ruc', RucPipe) ruc: string, @Usuario() u: UsuarioActual) {
    return this.servicio.obtener(ruc, u);
  }

  @Patch(':ruc')
  @Roles('super-admi')
  actualizar(@Param('ruc', RucPipe) ruc: string, @Body() dto: ClienteActualizarDto, @Usuario() u: UsuarioActual) {
    return this.servicio.actualizar(ruc, dto, u);
  }

  @Delete(':ruc')
  @Roles('super-admi')
  @HttpCode(204)
  async eliminar(@Param('ruc', RucPipe) ruc: string, @Usuario() u: UsuarioActual) {
    await this.servicio.eliminar(ruc, u);
  }

  @Get(':ruc/activos')
  activos(@Param('ruc', RucPipe) ruc: string, @Usuario() u: UsuarioActual, @Query() p: PaginacionDto) {
    return this.servicio.activosDe(ruc, u, p);
  }

  @Get(':ruc/servicios')
  servicios(@Param('ruc', RucPipe) ruc: string, @Usuario() u: UsuarioActual, @Query() p: PaginacionDto) {
    return this.servicio.serviciosDe(ruc, u, p);
  }
}
