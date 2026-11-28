import { Body, Controller, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Roles, Usuario, type UsuarioActual } from '../auth/usuario-actual';
import { IdPipe } from '../common/validacion';
import { EmpresaActualizarDto, EmpresaCrearDto, FiltroEmpresasDto } from './empresas.dto';
import { EmpresasService } from './empresas.service';

@Controller({ path: 'empresas', version: '1' })
export class EmpresasController {
  constructor(private readonly servicio: EmpresasService) {}

  @Get()
  @Roles('super-admi')
  listar(@Query() f: FiltroEmpresasDto) {
    return this.servicio.listar(f);
  }

  @Post()
  @Roles('super-admi')
  async crear(@Body() dto: EmpresaCrearDto, @Res({ passthrough: true }) res: Response) {
    const r = await this.servicio.crear(dto);
    res.location(`/api/v1/empresas/${r.empresa.id}`);
    return r;
  }

  @Get(':empresaId')
  obtener(@Param('empresaId', IdPipe) id: number, @Usuario() u: UsuarioActual) {
    return this.servicio.obtener(id, u);
  }

  @Patch(':empresaId')
  @Roles('super-admi')
  actualizar(@Param('empresaId', IdPipe) id: number, @Body() dto: EmpresaActualizarDto) {
    return this.servicio.actualizar(id, dto);
  }
}
