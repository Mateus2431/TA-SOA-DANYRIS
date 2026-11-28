import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';
import { Usuario, type UsuarioActual } from '../auth/usuario-actual';
import { PaginacionDto } from '../common/paginacion.dto';
import { ABooleano, IdPipe } from '../common/validacion';
import { NotificacionesService } from './notificaciones.service';

class FiltroNotificacionesDto extends PaginacionDto {
  @IsOptional()
  @ABooleano()
  @IsBoolean()
  read?: boolean;
}

/** Filtro opcional de PATCH /notificaciones: limita el cambio a las notificaciones de un ticket. */
class AlcanceMarcadoDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  ticketId?: number;
}

class NotificacionActualizarDto {
  @IsBoolean()
  read: boolean;
}

@Controller({ path: 'notificaciones', version: '1' })
export class NotificacionesController {
  constructor(private readonly servicio: NotificacionesService) {}

  @Get()
  listar(@Usuario() u: UsuarioActual, @Query() q: FiltroNotificacionesDto) {
    return this.servicio.listar(u.id, q.page, q.limit, q.read);
  }

  /**
   * Actualización parcial de la colección: aplica `read` a TODAS las notificaciones del usuario
   * autenticado (o solo a las de `?ticketId=`). Nunca toca notificaciones de otros usuarios.
   * Es idempotente y devuelve cuántas cambiaron de estado.
   */
  @Patch()
  marcarTodas(
    @Usuario() u: UsuarioActual,
    @Query() alcance: AlcanceMarcadoDto,
    @Body() dto: NotificacionActualizarDto,
  ) {
    return this.servicio.marcarTodas(u.id, dto.read, alcance.ticketId);
  }

  @Patch(':notificacionId')
  marcarUna(
    @Usuario() u: UsuarioActual,
    @Param('notificacionId', IdPipe) id: number,
    @Body() dto: NotificacionActualizarDto,
  ) {
    return this.servicio.marcarUna(u.id, id, dto.read);
  }
}
