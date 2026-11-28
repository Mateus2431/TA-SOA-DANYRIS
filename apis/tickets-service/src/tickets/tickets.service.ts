import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync, readFileSync, statSync } from 'fs';
import { join, resolve } from 'path';
import type { Configuracion } from '../config/configuracion';
import { tipoMime } from './adjuntos';
import { registrarEventoSeguridad } from '../common/eventos-seguridad';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, In, Repository, SelectQueryBuilder } from 'typeorm';
import { FirmaService } from '../criptografia/firma.service';
import { huellasDe, huellasDeArchivo } from '../criptografia/huellas';
import { Empresa } from '../empresas/empresa.entity';
import { AdjuntoHuella } from './adjunto-huella.entity';
import { esAdmin, type UsuarioActual } from '../auth/usuario-actual';
import { aHistorial, aSla, aTicket, aUsuarioResumen } from '../common/presentacion';
import { Problemas } from '../common/problema';
import { ConAdvertencias, Paginado } from '../common/respuesta';
import { CorreoService } from '../correo/correo.service';
import { TicketTemplates } from '../correo/plantillas/tickets';
import { ActivosClient, GarantiaResumen, TipoRecurso } from '../integracion/activos.client';
import { NotificacionesService } from '../notificaciones/notificaciones.service';
import { User } from '../usuarios/user.entity';
import { TicketHistory } from './ticket-history.entity';
import { Categoria, Ticket } from './ticket.entity';
import {
  AsignacionDto,
  CambioEstadoDto,
  ConformidadDto,
  FiltroTicketsDto,
  SlaDto,
  TicketActualizarDto,
  TicketCrearDto,
} from './tickets.dto';
import { ESTADOS_ASIGNABLES, evaluarTransicion } from './transiciones';

const ORDEN_PRIORIDAD = `CASE t.prioridad WHEN 'muy_bajo' THEN 1 WHEN 'bajo' THEN 2 WHEN 'media' THEN 3 WHEN 'alta' THEN 4 WHEN 'muy_alta' THEN 5 ELSE 0 END`;

/** Campos de PATCH /tickets/{id} que puede modificar cada perfil. */
const CAMPOS_POR_PERFIL = {
  admin: ['title', 'description', 'prioridad', 'categoria', 'tipo', 'activoSerie', 'servicioCodigo'],
  ti: ['prioridad', 'categoria', 'tipo', 'activoSerie', 'servicioCodigo'],
  solicitante: ['title', 'description', 'categoria', 'tipo', 'activoSerie', 'servicioCodigo'],
} as const;

interface Contexto {
  usuario: UsuarioActual;
  requestId?: string;
}

@Injectable()
export class TicketsService {
  constructor(
    @InjectRepository(Ticket) private readonly tickets: Repository<Ticket>,
    @InjectRepository(TicketHistory) private readonly historial: Repository<TicketHistory>,
    @InjectRepository(User) private readonly usuarios: Repository<User>,
    private readonly ds: DataSource,
    private readonly activos: ActivosClient,
    private readonly notificaciones: NotificacionesService,
    private readonly correo: CorreoService,
    private readonly firma: FirmaService,
    config: ConfigService,
  ) {
    this.dirAdjuntos = resolve(config.get<Configuracion>('app')!.adjuntos.directorio);
  }

  private readonly dirAdjuntos: string;

  // ───────────────────────────── Consultas ─────────────────────────────

  private base() {
    return this.tickets
      .createQueryBuilder('t')
      .leftJoinAndSelect('t.creator', 'creator')
      .leftJoinAndSelect('t.usuarioSolicitante', 'usuarioSolicitante')
      .leftJoinAndSelect('t.assignedTo', 'assignedTo');
  }

  /**
   * Alcance por rol y aislamiento multiempresa (RF-02, RNF-02):
   * admin/super-admi → tickets de su empresa; ti → los asignados; user → los que creó o solicitó.
   */
  private aplicarAlcance(qb: SelectQueryBuilder<Ticket>, u: UsuarioActual) {
    qb.andWhere('t.empresaId = :empresaId', { empresaId: u.empresaId ?? -1 });
    if (u.role === 'ti') qb.andWhere('t.assignedToId = :uid', { uid: u.id });
    if (u.role === 'user') {
      qb.andWhere(
        new Brackets((w) => w.where('t.creatorId = :uid', { uid: u.id }).orWhere('t.usuarioSolicitanteId = :uid')),
      );
    }
    return qb;
  }

  /** Busca un ticket dentro del alcance del usuario; fuera de alcance → 404. */
  async buscarVisible(id: number, u: UsuarioActual): Promise<Ticket> {
    const t = await this.aplicarAlcance(this.base().where('t.id = :id', { id }), u).getOne();
    if (!t) throw Problemas.noEncontrado(`El ticket ${id} no existe.`);
    return t;
  }

  async listar(f: FiltroTicketsDto, u: UsuarioActual) {
    const qb = this.aplicarAlcance(this.base(), u);
    if (f.status) qb.andWhere('t.status = :status', { status: f.status });
    if (f.prioridad) qb.andWhere('t.prioridad = :prioridad', { prioridad: f.prioridad });
    if (f.categoria) qb.andWhere('t.categoria = :categoria', { categoria: f.categoria });
    if (f.tipo) qb.andWhere('t.tipo = :tipo', { tipo: f.tipo });
    if (f.assignedToId) qb.andWhere('t.assignedToId = :asig', { asig: f.assignedToId });
    if (f.activoSerie) qb.andWhere('t.activoSerie = :serie', { serie: f.activoSerie });
    if (f.desde) qb.andWhere('t.createdAt >= :desde', { desde: `${f.desde}T00:00:00-05:00` });
    if (f.hasta) qb.andWhere('t.createdAt <= :hasta', { hasta: `${f.hasta}T23:59:59.999-05:00` });
    if (f.q) {
      const id = /^\d+$/.test(f.q) ? Number(f.q) : -1;
      qb.andWhere(
        new Brackets((w) =>
          w
            .where('t.title ILIKE :q', { q: `%${f.q}%` })
            .orWhere('t.description ILIKE :q')
            .orWhere('t.id = :qid', { qid: id }),
        ),
      );
    }

    const desc = f.orden.startsWith('-');
    const campo = f.orden.replace('-', '');
    if (campo === 'prioridad') qb.orderBy(ORDEN_PRIORIDAD, desc ? 'DESC' : 'ASC').addOrderBy('t.id', 'DESC');
    else qb.orderBy(`t.${campo}`, desc ? 'DESC' : 'ASC').addOrderBy('t.id', 'DESC');

    // Las uniones son ManyToOne (no multiplican filas), así que offset/limit es seguro.
    const [items, total] = await qb.offset(f.offset).limit(f.limit).getManyAndCount();
    return new Paginado(items.map(aTicket), total, f.page, f.limit);
  }

  /** Detalle del ticket enriquecido con la garantía del Servicio de Clientes y Activos. */
  async obtener(id: number, ctx: Contexto) {
    const t = await this.buscarVisible(id, ctx.usuario);
    const advertencias: string[] = [];
    let garantia: GarantiaResumen | null = null;

    const recurso = t.activoSerie
      ? { tipo: 'ACTIVO' as TipoRecurso, id: t.activoSerie }
      : t.servicioCodigo
        ? { tipo: 'SERVICIO' as TipoRecurso, id: t.servicioCodigo }
        : null;

    if (recurso) {
      const r = await this.activos.garantia(recurso.tipo, recurso.id, ctx.usuario, ctx.requestId);
      if (r.estado === 'ok') garantia = r.garantia;
      else if (r.estado === 'no-encontrado') {
        advertencias.push(
          `El ${recurso.tipo === 'ACTIVO' ? 'equipo' : 'servicio'} ${recurso.id} ya no figura en el Servicio de Clientes y Activos.`,
        );
      } else {
        advertencias.push(`No se pudo obtener la garantía: el Servicio de Clientes y Activos ${r.motivo}.`);
      }
    }
    return new ConAdvertencias({ ...aTicket(t), garantia }, advertencias);
  }

  async historialDe(id: number, u: UsuarioActual) {
    await this.buscarVisible(id, u);
    const items = await this.historial.find({
      where: { ticketId: id },
      relations: { actualizadoPor: true },
      order: { fecha: 'DESC', id: 'DESC' },
    });
    return items.map(aHistorial);
  }

  /** Verifica que el adjunto pertenezca al ticket (y que el ticket sea visible) antes de servirlo. */
  async verificarAdjunto(id: number, archivo: string, u: UsuarioActual) {
    const t = await this.buscarVisible(id, u);
    if (t.archivoNombre?.includes(archivo)) return;
    const enHistorial = await this.historial
      .createQueryBuilder('h')
      .where('h.ticketId = :id', { id })
      .andWhere('h.adjuntoNombre LIKE :nombre', { nombre: `%"${archivo}"%` })
      .getExists();
    if (!enHistorial) throw Problemas.noEncontrado(`El archivo ${archivo} no pertenece al ticket ${id}.`);
  }

  // ───────────────────────────── Comandos ─────────────────────────────

  async crear(dto: TicketCrearDto, archivos: string[], ctx: Contexto) {
    const u = ctx.usuario;
    if (!u.empresaId) throw Problemas.noProcesable('Su usuario no tiene una empresa asociada.');
    const advertencias: string[] = [];

    let solicitanteId: number | null = null;
    if (dto.usuarioSolicitanteId) {
      if (!esAdmin(u)) {
        throw Problemas.sinPermiso('Solo un administrador puede registrar tickets a nombre de otro usuario.');
      }
      const s = await this.usuarios.findOne({ where: { id: dto.usuarioSolicitanteId, empresaId: u.empresaId } });
      if (!s) {
        throw Problemas.noProcesable('El usuario solicitante no existe en su empresa.', [
          { campo: 'usuarioSolicitanteId', mensaje: 'no existe en su empresa' },
        ]);
      }
      solicitanteId = s.id;
    }

    const activoSerie = await this.validarVinculo('ACTIVO', dto.activoSerie, ctx, advertencias);
    const servicioCodigo = await this.validarVinculo('SERVICIO', dto.servicioCodigo, ctx, advertencias);

    const guardado = await this.ds.transaction(async (m) => {
      const t = await m.save(
        m.create(Ticket, {
          title: dto.title,
          description: dto.description,
          tipo: dto.tipo ?? 'incidencia',
          prioridad: dto.prioridad ?? 'media',
          categoria: dto.categoria ?? Categoria.OTROS,
          status: 'no iniciado',
          empresaId: u.empresaId,
          creatorId: u.id,
          usuarioSolicitanteId: solicitanteId,
          archivoNombre: archivos,
          activoSerie,
          servicioCodigo,
        }),
      );
      await m.save(
        m.create(TicketHistory, {
          ticketId: t.id,
          actualizadoPorId: u.id,
          statusNuevo: 'no iniciado',
          prioridadNueva: t.prioridad,
          mensaje: 'Ticket registrado.',
          adjuntoNombre: archivos,
        }),
      );
      await this.registrarHuellas(m, t.id, archivos);
      return t;
    });

    const t = await this.buscarPorId(guardado.id);
    await this.notificaciones.notificarAdmins(t, u.id, 'ticket_created', `Se creó el Ticket #${t.id}: ${t.title}`);
    if (solicitanteId) {
      await this.notificaciones.notificarA(
        [solicitanteId],
        t.id,
        'ticket_created',
        `Se registró el Ticket #${t.id} a tu nombre.`,
      );
    }
    this.correo.enviar(
      t.empresaId,
      [t.creator?.email, t.usuarioSolicitante?.email],
      `Nuevo Ticket #${t.id}`,
      TicketTemplates.creado({
        id: t.id,
        title: t.title,
        description: t.description,
        prioridad: t.prioridad,
        categoria: t.categoria,
      }),
    );

    return new ConAdvertencias(aTicket(t), advertencias);
  }

  async actualizar(id: number, dto: TicketActualizarDto, ctx: Contexto) {
    const u = ctx.usuario;
    const campos = Object.keys(dto) as (keyof TicketActualizarDto)[];
    if (campos.length === 0) throw Problemas.validacion('Debe enviar al menos un campo para actualizar.');

    const t = await this.buscarVisible(id, u);
    if (t.status === 'completado') throw Problemas.conflicto('El ticket está completado y no admite cambios.');

    const perfil = esAdmin(u)
      ? 'admin'
      : u.role === 'ti' && t.assignedToId === u.id
        ? 'ti'
        : t.creatorId === u.id || t.usuarioSolicitanteId === u.id
          ? 'solicitante'
          : null;
    if (!perfil) throw Problemas.sinPermiso('No participa en este ticket.');
    const permitidos: readonly string[] = CAMPOS_POR_PERFIL[perfil];
    const prohibidos = campos.filter((c) => !permitidos.includes(c));
    if (prohibidos.length) {
      throw Problemas.sinPermiso(`Su rol no puede modificar: ${prohibidos.join(', ')}.`);
    }
    if (perfil === 'solicitante' && t.status !== 'no iniciado') {
      throw Problemas.conflicto('El solicitante solo puede editar el ticket mientras está "no iniciado".');
    }

    const advertencias: string[] = [];
    if (dto.activoSerie !== undefined) {
      dto.activoSerie =
        dto.activoSerie === null ? null : await this.validarVinculo('ACTIVO', dto.activoSerie, ctx, advertencias);
    }
    if (dto.servicioCodigo !== undefined) {
      dto.servicioCodigo =
        dto.servicioCodigo === null
          ? null
          : await this.validarVinculo('SERVICIO', dto.servicioCodigo, ctx, advertencias);
    }

    const prioridadAnterior = t.prioridad;
    const cambiados = campos.filter((c) => (t as any)[c] !== (dto as any)[c]);
    if (cambiados.length === 0) return new ConAdvertencias(aTicket(t), advertencias);

    await this.ds.transaction(async (m) => {
      await m.update(Ticket, { id }, { ...dto });
      await m.save(
        m.create(TicketHistory, {
          ticketId: id,
          actualizadoPorId: u.id,
          prioridadAnterior: dto.prioridad && dto.prioridad !== prioridadAnterior ? prioridadAnterior : null,
          prioridadNueva: dto.prioridad && dto.prioridad !== prioridadAnterior ? dto.prioridad : null,
          mensaje: `Datos actualizados: ${cambiados.join(', ')}.`,
          adjuntoNombre: [],
        }),
      );
    });
    const actualizado = await this.buscarPorId(id);
    if (dto.prioridad && dto.prioridad !== prioridadAnterior) {
      await this.notificaciones.notificarInvolucrados(
        actualizado,
        u.id,
        'status_changed',
        `El Ticket #${id} cambió de prioridad a "${dto.prioridad}".`,
      );
    }
    return new ConAdvertencias(aTicket(actualizado), advertencias);
  }

  async cambiarEstado(id: number, dto: CambioEstadoDto, ctx: Contexto) {
    const u = ctx.usuario;
    const t = await this.buscarVisible(id, u);
    const autorizado = esAdmin(u) || (u.role === 'ti' && t.assignedToId === u.id);
    if (!autorizado) throw Problemas.sinPermiso('Solo el agente asignado o un administrador puede cambiar el estado.');

    const r = evaluarTransicion(t.status, dto.status);
    if (!r.permitida) throw Problemas.transicionInvalida(r.motivo);

    const anterior = t.status;
    const cambios: Partial<Ticket> = { status: dto.status, rechazadoPorUsuario: false };
    if (dto.status === 'en proceso' && !t.startedAt) cambios.startedAt = new Date();
    if (anterior === 'resuelto' && dto.status === 'en proceso') cambios.confirmadoPorUsuario = false;

    await this.ds.transaction(async (m) => {
      await m.update(Ticket, { id }, cambios);
      await m.save(
        m.create(TicketHistory, {
          ticketId: id,
          actualizadoPorId: u.id,
          statusAnterior: anterior,
          statusNuevo: dto.status,
          mensaje: dto.mensaje ?? null,
          adjuntoNombre: [],
        }),
      );
    });

    const act = await this.buscarPorId(id);
    await this.notificaciones.notificarInvolucrados(
      act,
      u.id,
      'status_changed',
      `El Ticket #${id} cambió de estado a "${dto.status}".`,
    );
    this.correo.enviar(
      act.empresaId,
      [act.creator?.email, act.usuarioSolicitante?.email],
      `Actualización del Ticket #${id}`,
      TicketTemplates.actualizado({ id, title: act.title, newStatus: dto.status, message: dto.mensaje }),
    );
    return aTicket(act);
  }

  async asignar(id: number, dto: AsignacionDto, ctx: Contexto) {
    const u = ctx.usuario;
    const t = await this.buscarVisible(id, u);
    if (!ESTADOS_ASIGNABLES.includes(t.status)) {
      throw Problemas.conflicto(`No se puede asignar un ticket en estado "${t.status}".`);
    }
    const agente = await this.usuarios.findOne({ where: { id: dto.assignedToId } });
    if (!agente || agente.empresaId !== t.empresaId) {
      throw Problemas.noProcesable('El agente no existe en la empresa del ticket.', [
        { campo: 'assignedToId', mensaje: 'no existe en la empresa del ticket' },
      ]);
    }
    if (agente.role !== 'ti') {
      throw Problemas.noProcesable('El usuario seleccionado no tiene rol "ti".', [
        { campo: 'assignedToId', mensaje: 'debe tener rol ti' },
      ]);
    }
    if (!agente.isActive) {
      throw Problemas.noProcesable('El agente seleccionado está deshabilitado.', [
        { campo: 'assignedToId', mensaje: 'está deshabilitado' },
      ]);
    }
    if (t.assignedToId === agente.id) return aTicket(t);

    const anterior = t.status;
    const nuevo = anterior === 'no iniciado' ? 'asignado' : anterior;
    await this.ds.transaction(async (m) => {
      await m.update(Ticket, { id }, { assignedToId: agente.id, status: nuevo });
      await m.save(
        m.create(TicketHistory, {
          ticketId: id,
          actualizadoPorId: u.id,
          statusAnterior: anterior !== nuevo ? anterior : null,
          statusNuevo: anterior !== nuevo ? nuevo : null,
          mensaje: `${t.assignedToId ? 'Reasignado' : 'Asignado'} a ${agente.username}.`,
          adjuntoNombre: [],
        }),
      );
    });

    const act = await this.buscarPorId(id);
    await this.notificaciones.notificarInvolucrados(
      act,
      u.id,
      'ticket_assigned',
      `El Ticket #${id} fue asignado a ${agente.username}.`,
    );
    const tpl = TicketTemplates.asignado({ id, title: act.title }, agente.username, agente.email);
    this.correo.enviar(
      act.empresaId,
      [agente.email, act.creator?.email, act.usuarioSolicitante?.email],
      `Ticket #${id} asignado a ${agente.username}`,
      tpl,
    );
    return aTicket(act);
  }

  /**
   * Conformidad del solicitante (RF-05). Es la única forma de completar un ticket:
   * - conforme=true  → resuelto ▶ completado (en la misma transacción se registra la conformidad).
   * - conforme=false → resuelto ▶ en proceso (reapertura).
   */
  async registrarConformidad(id: number, dto: ConformidadDto, ctx: Contexto) {
    const u = ctx.usuario;
    const t = await this.buscarVisible(id, u);
    if (t.creatorId !== u.id && t.usuarioSolicitanteId !== u.id) {
      throw Problemas.sinPermiso('Solo el creador o el solicitante pueden registrar su conformidad.');
    }
    if (t.status !== 'resuelto') {
      throw Problemas.transicionInvalida(
        `Solo se registra la conformidad de un ticket "resuelto" (estado actual: "${t.status}").`,
      );
    }

    const ahora = new Date();
    const nuevo = dto.conforme ? 'completado' : 'en proceso';
    const cambios: Partial<Ticket> = dto.conforme
      ? { status: nuevo, confirmadoPorUsuario: true, fechaConfirmacion: ahora, rechazadoPorUsuario: false }
      : { status: nuevo, confirmadoPorUsuario: false, rechazadoPorUsuario: true, fechaRechazo: ahora };

    await this.ds.transaction(async (m) => {
      await m.update(Ticket, { id }, cambios);
      await m.save(
        m.create(TicketHistory, {
          ticketId: id,
          actualizadoPorId: u.id,
          statusAnterior: 'resuelto',
          statusNuevo: nuevo,
          mensaje:
            (dto.conforme
              ? 'Conformidad registrada: el ticket se completa.'
              : 'Resolución no conforme: el ticket se reabre.') + (dto.mensaje ? ` ${dto.mensaje}` : ''),
          adjuntoNombre: [],
        }),
      );
    });

    const act = await this.buscarPorId(id);
    await this.notificaciones.notificarInvolucrados(
      act,
      u.id,
      dto.conforme ? 'ticket_confirmed' : 'ticket_rejected',
      dto.conforme
        ? `El Ticket #${id} fue completado con la conformidad del solicitante.`
        : `El Ticket #${id} fue rechazado y volvió a "en proceso".`,
    );
    const tpl = dto.conforme
      ? TicketTemplates.confirmado({ id, title: act.title })
      : TicketTemplates.rechazado({ id, title: act.title, status: act.status });
    this.correo.enviar(
      act.empresaId,
      [act.creator?.email, act.usuarioSolicitante?.email, act.assignedTo?.email],
      `Ticket #${id} ${dto.conforme ? 'confirmado' : 'rechazado'}`,
      tpl,
    );
    return aTicket(act);
  }

  async definirSla(id: number, dto: SlaDto, ctx: Contexto) {
    const t = await this.buscarVisible(id, ctx.usuario);
    if (t.status === 'completado') throw Problemas.conflicto('No se define SLA para un ticket completado.');

    const totalMin = dto.totalMinutos ?? (dto.dias ?? 0) * 24 * 60;
    const gp = dto.greenPct ?? 0.6;
    const yp = dto.yellowPct ?? 0.3;
    const rp = dto.redPct ?? 0.1;
    const suma = gp + yp + rp || 1;
    const inicio = new Date();
    const ms = (min: number) => new Date(inicio.getTime() + Math.round(min) * 60_000);

    await this.ds.transaction(async (m) => {
      await m.update(
        Ticket,
        { id },
        {
          slaTotalMinutos: totalMin,
          slaStartAt: inicio,
          slaGreenEndAt: ms(totalMin * (gp / suma)),
          slaYellowEndAt: ms(totalMin * ((gp + yp) / suma)),
          deadlineAt: ms(totalMin),
        },
      );
      await m.save(
        m.create(TicketHistory, {
          ticketId: id,
          actualizadoPorId: ctx.usuario.id,
          mensaje: `SLA definido: ${totalMin} minutos.`,
          adjuntoNombre: [],
        }),
      );
    });
    return aSla(await this.buscarPorId(id))!;
  }

  async obtenerSla(id: number, u: UsuarioActual) {
    const sla = aSla(await this.buscarVisible(id, u));
    if (!sla) throw Problemas.noEncontrado(`El ticket ${id} no tiene un SLA definido.`);
    return sla;
  }

  // ───────────────────────────── Adjuntos ─────────────────────────────

  private aAdjunto(
    ticketId: number,
    nombre: string,
    origen: 'registro' | 'comentario' | 'adjunto',
    fecha: Date,
    por: User | null | undefined,
    huella?: AdjuntoHuella,
  ) {
    const ruta = join(this.dirAdjuntos, nombre);
    return {
      nombre,
      url: `/api/v1/tickets/${ticketId}/adjuntos/${nombre}`,
      tipo: tipoMime(nombre),
      tamanoBytes: existsSync(ruta) ? statSync(ruta).size : null,
      origen,
      fecha: new Date(fecha).toISOString(),
      subidoPor: aUsuarioResumen(por),
      huellas: huella ? { sha256: huella.sha256, sha512: huella.sha512 } : null,
    };
  }

  /** Calcula y guarda el SHA-256 y SHA-512 de los archivos recién recibidos (misma transacción). */
  private async registrarHuellas(m: EntityManager, ticketId: number, archivos: string[]) {
    if (!archivos.length) return;
    await m.save(
      archivos.map((nombre) =>
        m.create(AdjuntoHuella, { nombre, ticketId, ...huellasDeArchivo(join(this.dirAdjuntos, nombre)) }),
      ),
    );
  }

  private async huellas(nombres: string[]) {
    const lista = nombres.length ? await this.ds.getRepository(AdjuntoHuella).findBy({ nombre: In(nombres) }) : [];
    return new Map(lista.map((h) => [h.nombre, h]));
  }

  /**
   * Lee un adjunto para descargarlo y comprueba su integridad: si el SHA-512 ya no coincide con el
   * registrado al subirlo, el archivo fue modificado fuera de la aplicación y no se entrega (409).
   */
  async leerAdjuntoVerificado(nombre: string) {
    const ruta = join(this.dirAdjuntos, nombre);
    if (!existsSync(ruta)) throw Problemas.noEncontrado(`El archivo ${nombre} ya no está disponible.`);
    const contenido = readFileSync(ruta);
    const registrada = await this.ds.getRepository(AdjuntoHuella).findOneBy({ nombre });
    const actual = huellasDe(contenido);
    if (registrada && registrada.sha512 !== actual.sha512) {
      registrarEventoSeguridad('integridad-adjunto', { archivo: nombre, ticketId: registrada.ticketId });
      throw Problemas.conflicto(
        `La integridad del archivo ${nombre} no se pudo comprobar: su SHA-512 no coincide con el registrado al subirlo.`,
      );
    }
    return { contenido, sha256: actual.sha256, sha512: actual.sha512, verificado: Boolean(registrada) };
  }

  /** Lista todos los adjuntos del ticket: los del registro inicial y los agregados después. */
  async listarAdjuntos(id: number, u: UsuarioActual) {
    const t = await this.buscarVisible(id, u);
    const hist = await this.historial.find({
      where: { ticketId: id },
      relations: { actualizadoPor: true },
      order: { fecha: 'ASC', id: 'ASC' },
    });
    const iniciales = new Set(t.archivoNombre ?? []);
    const nombres = [...iniciales, ...hist.flatMap((h) => h.adjuntoNombre ?? [])];
    const huellas = await this.huellas(nombres);
    const lista = (t.archivoNombre ?? []).map((n) =>
      this.aAdjunto(id, n, 'registro', t.createdAt, t.creator, huellas.get(n)),
    );
    for (const h of hist) {
      for (const n of h.adjuntoNombre ?? []) {
        if (iniciales.has(n)) continue;
        lista.push(
          this.aAdjunto(
            id,
            n,
            h.mensaje?.startsWith('Adjuntos agregados') ? 'adjunto' : 'comentario',
            h.fecha,
            h.actualizadoPor,
            huellas.get(n),
          ),
        );
      }
    }
    return lista;
  }

  /**
   * GET /tickets/{id}/constancia: constancia de conformidad firmada digitalmente (ECDSA P-384 / SHA-384).
   * Solo existe para tickets completados; incluye las huellas SHA-256/SHA-512 de los adjuntos, de modo que
   * la constancia también acredita qué evidencias tenía el ticket al cerrarse.
   */
  async constancia(id: number, u: UsuarioActual) {
    const t = await this.buscarVisible(id, u);
    if (t.status !== 'completado') {
      throw Problemas.conflicto(
        `El ticket ${id} está "${t.status}": la constancia se emite cuando el solicitante da su conformidad.`,
      );
    }
    const cierre = await this.historial.findOne({
      where: { ticketId: id, statusNuevo: 'completado' },
      relations: { actualizadoPor: true },
      order: { fecha: 'DESC', id: 'DESC' },
    });
    const empresa = t.empresaId ? await this.ds.getRepository(Empresa).findOneBy({ id: t.empresaId }) : null;
    const adjuntos = await this.listarAdjuntos(id, u);
    return this.firma.firmar({
      tipo: 'constancia-de-conformidad',
      version: 1,
      emitida: new Date().toISOString(),
      emisor: 'DANYRIS S.A.C. · Servicio de Tickets',
      ticket: {
        id: t.id,
        uri: `https://danyris.test/tickets/${t.id}`,
        titulo: t.title,
        tipo: t.tipo,
        categoria: t.categoria,
        prioridad: t.prioridad,
        estado: t.status,
        registrado: new Date(t.createdAt).toISOString(),
        completado: cierre ? new Date(cierre.fecha).toISOString() : null,
        activoSerie: t.activoSerie ?? null,
        servicioCodigo: t.servicioCodigo ?? null,
      },
      empresa: { id: t.empresaId, ruc: empresa?.ruc ?? null },
      conformidad: {
        registradaPor: cierre?.actualizadoPor
          ? { id: cierre.actualizadoPor.id, nombre: cierre.actualizadoPor.username }
          : null,
        mensaje: cierre?.mensaje ?? null,
      },
      adjuntos: adjuntos.map((a) => ({
        nombre: a.nombre,
        sha256: a.huellas?.sha256 ?? null,
        sha512: a.huellas?.sha512 ?? null,
      })),
    });
  }

  /** POST /tickets/{id}/adjuntos: registra archivos en el ticket y deja constancia en el historial. */
  async agregarAdjuntos(id: number, archivos: string[], ctx: Contexto) {
    const u = ctx.usuario;
    if (archivos.length === 0) {
      throw Problemas.validacion('Debe adjuntar al menos un archivo en el campo "archivos".', [
        { campo: 'archivos', mensaje: 'debe contener entre 1 y 3 archivos' },
      ]);
    }
    const t = await this.buscarVisible(id, u);
    if (t.status === 'completado') throw Problemas.conflicto('El ticket está completado y no admite nuevos adjuntos.');
    const h = await this.ds.transaction(async (m) => {
      const guardado = await m.save(
        m.create(TicketHistory, {
          ticketId: id,
          actualizadoPorId: u.id,
          mensaje: `Adjuntos agregados (${archivos.length}).`,
          adjuntoNombre: archivos,
        }),
      );
      await this.registrarHuellas(m, id, archivos);
      return guardado;
    });
    await this.notificaciones.notificarInvolucrados(
      t,
      u.id,
      'comment_added',
      `Se agregaron adjuntos al Ticket #${id}.`,
    );
    const autor = await this.usuarios.findOne({ where: { id: u.id } });
    const huellas = await this.huellas(archivos);
    return archivos.map((n) => this.aAdjunto(id, n, 'adjunto', h.fecha, autor, huellas.get(n)));
  }

  async comentar(id: number, mensaje: string | undefined, archivos: string[], ctx: Contexto) {
    const u = ctx.usuario;
    if (!mensaje && archivos.length === 0) {
      throw Problemas.validacion('Debe enviar un mensaje o al menos un archivo.', [
        { campo: 'mensaje', mensaje: 'es obligatorio si no se adjuntan archivos' },
      ]);
    }
    const t = await this.buscarVisible(id, u);
    if (t.status === 'completado') throw Problemas.conflicto('El ticket está completado y no admite comentarios.');

    const h = await this.ds.transaction(async (m) => {
      const guardado = await m.save(
        m.create(TicketHistory, {
          ticketId: id,
          actualizadoPorId: u.id,
          mensaje: mensaje ?? null,
          adjuntoNombre: archivos,
        }),
      );
      await this.registrarHuellas(m, id, archivos);
      return guardado;
    });
    await this.notificaciones.notificarInvolucrados(
      t,
      u.id,
      'comment_added',
      `Nuevo comentario/adjunto en el Ticket #${id}.`,
    );
    this.correo.enviar(
      t.empresaId,
      [t.creator?.email, t.usuarioSolicitante?.email, t.assignedTo?.email].filter((e) => e !== u.email),
      `Actualización del Ticket #${id}`,
      TicketTemplates.actualizado({ id, title: t.title, message: mensaje }),
    );
    const creado = await this.historial.findOneOrFail({ where: { id: h.id }, relations: { actualizadoPor: true } });
    return aHistorial(creado);
  }

  // ───────────────────────────── Apoyo ─────────────────────────────

  private buscarPorId(id: number) {
    return this.base().where('t.id = :id', { id }).getOneOrFail();
  }

  /**
   * Verifica con el Servicio de Clientes y Activos que el equipo/servicio exista y sea del cliente.
   * Si el servicio no está disponible se acepta el valor y se informa una advertencia.
   */
  private async validarVinculo(
    tipo: TipoRecurso,
    id: string | undefined | null,
    ctx: Contexto,
    advertencias: string[],
  ) {
    if (!id) return null;
    const r = await this.activos.verificar(tipo, id, ctx.usuario, ctx.requestId);
    const nombre = tipo === 'ACTIVO' ? 'equipo' : 'servicio';
    const campo = tipo === 'ACTIVO' ? 'activoSerie' : 'servicioCodigo';
    if (r.estado === 'no-encontrado') {
      throw Problemas.noProcesable(`El ${nombre} ${id} no existe o no pertenece a su empresa.`, [
        { campo, mensaje: 'no existe o no pertenece a su empresa' },
      ]);
    }
    if (r.estado === 'no-disponible') {
      advertencias.push(
        `No se pudo verificar el ${nombre} ${id}: el Servicio de Clientes y Activos ${r.motivo}. Se registró sin verificar.`,
      );
      return id;
    }
    return r.id;
  }
}
