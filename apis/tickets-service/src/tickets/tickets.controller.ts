import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { basename } from 'path';
import { Roles, Usuario, type UsuarioActual } from '../auth/usuario-actual';
import { IdPipe } from '../common/validacion';
import {
  AsignacionDto,
  CambioEstadoDto,
  ComentarioDto,
  ConformidadDto,
  FiltroTicketsDto,
  SlaDto,
  TicketActualizarDto,
  TicketCrearDto,
} from './tickets.dto';
import { TicketsService } from './tickets.service';
import { tipoMime, verificarContenido } from './adjuntos';
import { AntivirusService } from './antivirus';

const ctx = (u: UsuarioActual, req: Request) => ({ usuario: u, requestId: (req as any).requestId as string });
/** Datos (sin contenido) que acompañan a un evento de seguridad en el registro que lee Wazuh. */
const datosEvento = (u: UsuarioActual, req: Request, ticketId?: number) => ({
  requestId: (req as any).requestId,
  usuarioId: u.id,
  empresaId: u.empresaId,
  ticketId: ticketId ?? null,
  ip: req.header('x-forwarded-for')?.split(',')[0].trim() || req.ip,
});

@Controller({ path: 'tickets', version: '1' })
export class TicketsController {
  constructor(
    private readonly servicio: TicketsService,
    private readonly antivirus: AntivirusService,
  ) {}

  /** Valida firma de tipo y analiza con el antivirus: devuelve los nombres guardados de los archivos. */
  private async adjuntosSeguros(
    archivos: Express.Multer.File[] | undefined,
    u: UsuarioActual,
    req: Request,
    ticketId?: number,
  ) {
    const nombres = verificarContenido(archivos);
    await this.antivirus.analizar(archivos, datosEvento(u, req, ticketId));
    return nombres;
  }

  @Get()
  listar(@Query() f: FiltroTicketsDto, @Usuario() u: UsuarioActual) {
    return this.servicio.listar(f, u);
  }

  @Post()
  @UseInterceptors(FilesInterceptor('archivos', 3))
  async crear(
    @Body() dto: TicketCrearDto,
    @UploadedFiles() archivos: Express.Multer.File[],
    @Usuario() u: UsuarioActual,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.servicio.crear(dto, await this.adjuntosSeguros(archivos, u, req), ctx(u, req));
    res.location(`/api/v1/tickets/${r.data.id}`);
    return r;
  }

  @Get(':ticketId')
  obtener(@Param('ticketId', IdPipe) id: number, @Usuario() u: UsuarioActual, @Req() req: Request) {
    return this.servicio.obtener(id, ctx(u, req));
  }

  @Patch(':ticketId')
  actualizar(
    @Param('ticketId', IdPipe) id: number,
    @Body() dto: TicketActualizarDto,
    @Usuario() u: UsuarioActual,
    @Req() req: Request,
  ) {
    return this.servicio.actualizar(id, dto, ctx(u, req));
  }

  @Patch(':ticketId/estado')
  cambiarEstado(
    @Param('ticketId', IdPipe) id: number,
    @Body() dto: CambioEstadoDto,
    @Usuario() u: UsuarioActual,
    @Req() req: Request,
  ) {
    return this.servicio.cambiarEstado(id, dto, ctx(u, req));
  }

  @Patch(':ticketId/asignacion')
  @Roles('admin', 'super-admi')
  asignar(
    @Param('ticketId', IdPipe) id: number,
    @Body() dto: AsignacionDto,
    @Usuario() u: UsuarioActual,
    @Req() req: Request,
  ) {
    return this.servicio.asignar(id, dto, ctx(u, req));
  }

  @Put(':ticketId/conformidad')
  conformidad(
    @Param('ticketId', IdPipe) id: number,
    @Body() dto: ConformidadDto,
    @Usuario() u: UsuarioActual,
    @Req() req: Request,
  ) {
    return this.servicio.registrarConformidad(id, dto, ctx(u, req));
  }

  @Get(':ticketId/sla')
  obtenerSla(@Param('ticketId', IdPipe) id: number, @Usuario() u: UsuarioActual) {
    return this.servicio.obtenerSla(id, u);
  }

  @Put(':ticketId/sla')
  @Roles('admin', 'super-admi')
  sla(@Param('ticketId', IdPipe) id: number, @Body() dto: SlaDto, @Usuario() u: UsuarioActual, @Req() req: Request) {
    return this.servicio.definirSla(id, dto, ctx(u, req));
  }

  @Get(':ticketId/historial')
  historial(@Param('ticketId', IdPipe) id: number, @Usuario() u: UsuarioActual) {
    return this.servicio.historialDe(id, u);
  }

  @Post(':ticketId/comentarios')
  @UseInterceptors(FilesInterceptor('archivos', 3))
  async comentar(
    @Param('ticketId', IdPipe) id: number,
    @Body() dto: ComentarioDto,
    @UploadedFiles() archivos: Express.Multer.File[],
    @Usuario() u: UsuarioActual,
    @Req() req: Request,
  ) {
    return this.servicio.comentar(id, dto.mensaje, await this.adjuntosSeguros(archivos, u, req, id), ctx(u, req));
  }

  @Get(':ticketId/adjuntos')
  adjuntos(@Param('ticketId', IdPipe) id: number, @Usuario() u: UsuarioActual) {
    return this.servicio.listarAdjuntos(id, u);
  }

  /** Registra uno a tres archivos en el ticket sin necesidad de un comentario (campo multipart "archivos"). */
  @Post(':ticketId/adjuntos')
  @UseInterceptors(FilesInterceptor('archivos', 3))
  async agregarAdjuntos(
    @Param('ticketId', IdPipe) id: number,
    @UploadedFiles() archivos: Express.Multer.File[],
    @Usuario() u: UsuarioActual,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.servicio.agregarAdjuntos(id, await this.adjuntosSeguros(archivos, u, req, id), ctx(u, req));
    res.location(r[0].url);
    return r;
  }

  @Get(':ticketId/adjuntos/:archivo')
  async descargar(
    @Param('ticketId', IdPipe) id: number,
    @Param('archivo') archivo: string,
    @Usuario() u: UsuarioActual,
    @Res({ passthrough: true }) res: Response,
  ) {
    const nombre = basename(archivo); // evita recorrer directorios (../)
    await this.servicio.verificarAdjunto(id, nombre, u);
    const a = await this.servicio.leerAdjuntoVerificado(nombre);
    res.setHeader('Content-Disposition', `inline; filename="${nombre}"`);
    // Integridad del contenido (RFC 9530): el cliente puede comparar el SHA-512 con el que figura en la lista.
    res.setHeader(
      'Repr-Digest',
      `sha-256=:${Buffer.from(a.sha256, 'hex').toString('base64')}:, sha-512=:${Buffer.from(a.sha512, 'hex').toString('base64')}:`,
    );
    return new StreamableFile(a.contenido, { type: tipoMime(nombre) });
  }

  /** Constancia de conformidad firmada digitalmente (solo tickets completados). */
  @Get(':ticketId/constancia')
  constancia(@Param('ticketId', IdPipe) id: number, @Usuario() u: UsuarioActual) {
    return this.servicio.constancia(id, u);
  }
}
