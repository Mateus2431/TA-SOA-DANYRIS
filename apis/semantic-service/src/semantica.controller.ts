import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { Request, Response } from 'express';
import { Roles, Usuario, type UsuarioActual } from './auth/usuario-actual';
import { Problemas } from './common/problema';
import { SinEnvoltura } from './common/respuesta';
import { ConsultasService } from './consultas/consultas.service';
import { convertir, FORMATOS, formatoPedido } from './rdf/formatos';
import { SincronizacionService, ONTOLOGIA_TTL } from './sincronizacion/sincronizacion.service';

class ConsultaDto {
  @IsString()
  @MaxLength(4000)
  consulta: string;
}

class BusquedaDto {
  @IsString()
  @MaxLength(60)
  concepto: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  estado?: string;
}

const id = (v: string) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1)
    throw Problemas.validacion('El id debe ser un entero positivo.', [
      { campo: 'ticketId', mensaje: 'entero positivo' },
    ]);
  return n;
};

/**
 * API REST del grafo de conocimiento (/api/v1/semantica/...). Las respuestas JSON siguen la envoltura
 * común { data, meta }; las representaciones RDF (Turtle, JSON-LD, N-Triples) se negocian con Accept.
 */
@Controller({ path: 'semantica', version: '1' })
export class SemanticaController {
  constructor(
    private readonly sincronizacion: SincronizacionService,
    private readonly consultas: ConsultasService,
  ) {}

  /** Ontología DANYRIS en Turtle (por defecto) o JSON-LD. */
  @Get('ontologia')
  @SinEnvoltura()
  ontologia(@Req() req: Request, @Res() res: Response) {
    const formato = formatoPedido(req.headers.accept);
    const ttl = ONTOLOGIA_TTL();
    res.type(FORMATOS[formato]).send(formato === 'turtle' ? ttl : convertir(ttl, 'text/turtle', formato));
  }

  /** Reconstruye el grafo RDF de la empresa del usuario a partir de las API de los servicios (idempotente). */
  @Post('sincronizaciones')
  @HttpCode(201)
  @Roles('admin', 'super-admi')
  @Header('Location', '/api/v1/semantica/sincronizaciones/ultima')
  sincronizar(@Usuario() u: UsuarioActual) {
    return this.sincronizacion.sincronizar(u);
  }

  @Get('sincronizaciones/ultima')
  ultima(@Usuario() u: UsuarioActual) {
    return this.sincronizacion.ultima(u);
  }

  @Get('tickets')
  buscar(@Query() q: BusquedaDto, @Usuario() u: UsuarioActual) {
    return this.consultas.buscarPorConcepto(u, q.concepto, q.estado);
  }

  @Get('tickets/:ticketId/contexto')
  contexto(@Param('ticketId') ticketId: string, @Usuario() u: UsuarioActual) {
    return this.consultas.contexto(u, id(ticketId));
  }

  @Get('tickets/:ticketId/similares')
  similares(@Param('ticketId') ticketId: string, @Usuario() u: UsuarioActual) {
    return this.consultas.similares(u, id(ticketId));
  }

  @Get('activos/:serie/historial')
  historial(@Param('serie') serie: string, @Usuario() u: UsuarioActual) {
    return this.consultas.historialActivo(u, serie);
  }

  @Get('garantias/reclamables')
  reclamables(@Usuario() u: UsuarioActual) {
    return this.consultas.reclamables(u);
  }

  @Get('proveedores/incidencias')
  proveedores(@Usuario() u: UsuarioActual) {
    return this.consultas.incidenciasPorProveedor(u);
  }

  @Get('estadisticas')
  estadisticas(@Usuario() u: UsuarioActual) {
    return this.consultas.estadisticas(u);
  }

  /** Linked Data: descripción RDF de cualquier recurso https://danyris.test/... del grafo de la empresa. */
  @Get('recursos')
  @SinEnvoltura()
  async recurso(@Query('uri') uri: string, @Usuario() u: UsuarioActual, @Req() req: Request, @Res() res: Response) {
    const formato = formatoPedido(req.headers.accept);
    const nt = await this.consultas.describir(u, String(uri ?? ''));
    res.type(FORMATOS[formato]).send(convertir(nt, 'application/n-triples', formato));
  }

  /** Consulta SPARQL de solo lectura (SELECT/ASK) sobre el grafo de la empresa; resultado SPARQL JSON. */
  @Post('consultas')
  @HttpCode(200)
  @Roles('admin', 'super-admi', 'ti')
  consulta(@Body() dto: ConsultaDto, @Usuario() u: UsuarioActual) {
    return this.consultas.libre(u, dto.consulta);
  }
}
