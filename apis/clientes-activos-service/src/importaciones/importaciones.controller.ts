import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsIn, IsOptional } from 'class-validator';
import type { Response } from 'express';
import { Roles, Usuario, type UsuarioActual } from '../auth/usuario-actual';
import { PaginacionDto } from '../common/paginacion.dto';
import { Problemas } from '../common/problema';
import { UuidPipe } from '../common/validacion';
import { type EstadoImportacion, TIPOS_IMPORTACION, type TipoImportacion } from './importacion.entity';
import { ImportacionesService } from './importaciones.service';
import { PerfiladoService } from './perfilado.service';
import { plantillaCsv } from './plantillas';

class ImportacionCrearDto {
  @IsIn(TIPOS_IMPORTACION)
  tipo: TipoImportacion;
}

class FiltroImportacionesDto extends PaginacionDto {
  @IsOptional() @IsIn(TIPOS_IMPORTACION) tipo?: TipoImportacion;
  @IsOptional() @IsIn(['PENDIENTE', 'PROCESANDO', 'COMPLETADA', 'FALLIDA']) estado?: EstadoImportacion;
}

class TipoPlantillaDto {
  @IsIn(TIPOS_IMPORTACION)
  tipo: TipoImportacion;
}

@Controller({ path: 'importaciones', version: '1' })
export class ImportacionesController {
  constructor(
    private readonly servicio: ImportacionesService,
    private readonly perfilado: PerfiladoService,
  ) {}

  /** Plantilla CSV del tipo indicado (encabezados + fila de ejemplo). Se declara antes de :importacionId. */
  @Get('plantillas/:tipo')
  plantilla(@Param() p: TipoPlantillaDto) {
    return new StreamableFile(Buffer.from(plantillaCsv(p.tipo), 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="plantilla-${p.tipo}.csv"`,
    });
  }

  @Get()
  @Roles('super-admi')
  listar(@Query() f: FiltroImportacionesDto) {
    return this.servicio.listar(f, f.tipo, f.estado);
  }

  @Post()
  @Roles('super-admi')
  @HttpCode(202)
  @UseInterceptors(FileInterceptor('archivo'))
  async crear(
    @Body() dto: ImportacionCrearDto,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @Usuario() u: UsuarioActual,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!archivo) {
      throw Problemas.validacion('Debe adjuntar un archivo en el campo "archivo".', [
        { campo: 'archivo', mensaje: 'es obligatorio' },
      ]);
    }
    const imp = await this.servicio.aceptar(dto.tipo, archivo, u);
    res.location(`/api/v1/importaciones/${imp.id}`);
    return imp;
  }

  /**
   * Perfil de una fuente antes de importarla: aplica las mismas validaciones que la carga y detecta
   * incompatibilidades entre fuentes (claves duplicadas, referencias inexistentes, fechas mezcladas,
   * RUC mal digitados, variantes de escritura). No guarda nada; responde 200 con el informe.
   */
  @Post('perfiles')
  @Roles('super-admi')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('archivo'))
  perfilar(@Body() dto: ImportacionCrearDto, @UploadedFile() archivo: Express.Multer.File | undefined) {
    if (!archivo) {
      throw Problemas.validacion('Debe adjuntar un archivo en el campo "archivo".', [
        { campo: 'archivo', mensaje: 'es obligatorio' },
      ]);
    }
    return this.perfilado.perfilar(dto.tipo, archivo);
  }

  @Get(':importacionId')
  @Roles('super-admi')
  obtener(@Param('importacionId', UuidPipe) id: string) {
    return this.servicio.obtener(id);
  }
}
