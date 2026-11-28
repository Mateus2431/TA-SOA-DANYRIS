import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Roles, Usuario, type UsuarioActual } from '../auth/usuario-actual';
import { IdPipe } from '../common/validacion';
import { FiltroUsuariosDto, UsuarioActualizarDto, UsuarioCrearDto } from './usuarios.dto';
import { UsuariosService } from './usuarios.service';

@Controller({ path: 'usuarios', version: '1' })
export class UsuariosController {
  constructor(private readonly servicio: UsuariosService) {}

  @Get()
  @Roles('admin', 'super-admi', 'ti')
  listar(@Usuario() u: UsuarioActual, @Query() f: FiltroUsuariosDto) {
    return this.servicio.listar(u, f);
  }

  @Post()
  @Roles('admin', 'super-admi')
  async crear(@Usuario() u: UsuarioActual, @Body() dto: UsuarioCrearDto, @Res({ passthrough: true }) res: Response) {
    const creado = await this.servicio.crear(u, dto);
    res.location(`/api/v1/usuarios/${creado.id}`);
    return creado;
  }

  @Get(':usuarioId')
  obtener(@Param('usuarioId', IdPipe) id: number, @Usuario() u: UsuarioActual) {
    return this.servicio.obtener(id, u);
  }

  @Patch(':usuarioId')
  @Roles('admin', 'super-admi')
  actualizar(@Param('usuarioId', IdPipe) id: number, @Usuario() u: UsuarioActual, @Body() dto: UsuarioActualizarDto) {
    return this.servicio.actualizar(id, u, dto);
  }

  @Delete(':usuarioId')
  @Roles('admin', 'super-admi')
  @HttpCode(204)
  async eliminar(@Param('usuarioId', IdPipe) id: number, @Usuario() u: UsuarioActual) {
    await this.servicio.eliminar(id, u);
  }
}
