import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { aNotificacion } from '../common/presentacion';
import { Problemas } from '../common/problema';
import { Paginado } from '../common/respuesta';
import { Ticket } from '../tickets/ticket.entity';
import { User } from '../usuarios/user.entity';
import { Notification, TipoNotificacion } from './notification.entity';

@Injectable()
export class NotificacionesService {
  constructor(
    @InjectRepository(Notification) private readonly repo: Repository<Notification>,
    @InjectRepository(User) private readonly usuarios: Repository<User>,
  ) {}

  /** Notifica a creador, solicitante y agente asignado (excepto a quien hizo la acción). */
  async notificarInvolucrados(ticket: Ticket, actorId: number, tipo: TipoNotificacion, mensaje: string) {
    const ids = [ticket.creatorId, ticket.usuarioSolicitanteId, ticket.assignedToId].filter(
      (id): id is number => !!id && id !== actorId,
    );
    await this.crear([...new Set(ids)], ticket.id, tipo, mensaje);
  }

  /** Notifica a los administradores de la empresa (por ejemplo, ante un ticket nuevo). */
  async notificarAdmins(ticket: Ticket, actorId: number, tipo: TipoNotificacion, mensaje: string) {
    const admins = await this.usuarios.find({
      where: { empresaId: ticket.empresaId!, role: In(['admin', 'super-admi']), isActive: true },
      select: { id: true },
    });
    await this.crear(
      admins.map((a) => a.id).filter((id) => id !== actorId),
      ticket.id,
      tipo,
      mensaje,
    );
  }

  async notificarA(userIds: number[], ticketId: number, tipo: TipoNotificacion, mensaje: string) {
    await this.crear(userIds, ticketId, tipo, mensaje);
  }

  private async crear(userIds: number[], ticketId: number, type: TipoNotificacion, message: string) {
    if (!userIds.length) return;
    await this.repo.insert(userIds.map((userId) => ({ userId, ticketId, type, message })));
  }

  async listar(userId: number, page: number, limit: number, read?: boolean) {
    const where = { userId, ...(read === undefined ? {} : { isRead: read }) };
    const [items, total] = await this.repo.findAndCount({
      where,
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return new Paginado(items.map(aNotificacion), total, page, limit);
  }

  async marcarTodas(userId: number, read: boolean, ticketId?: number) {
    const r = await this.repo.update({ userId, isRead: !read, ...(ticketId ? { ticketId } : {}) }, { isRead: read });
    const pendientes = await this.repo.count({ where: { userId, isRead: false } });
    return { read, ticketId: ticketId ?? null, actualizadas: r.affected ?? 0, noLeidas: pendientes };
  }

  async marcarUna(userId: number, id: number, read: boolean) {
    const n = await this.repo.findOne({ where: { id, userId } });
    if (!n) throw Problemas.noEncontrado(`La notificación ${id} no existe.`);
    n.isRead = read;
    await this.repo.save(n);
    return aNotificacion(n);
  }
}
