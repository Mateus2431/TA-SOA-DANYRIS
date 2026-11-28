import type { Empresa } from '../empresas/empresa.entity';
import type { Notification } from '../notificaciones/notification.entity';
import type { TicketHistory } from '../tickets/ticket-history.entity';
import type { Ticket } from '../tickets/ticket.entity';
import type { User } from '../usuarios/user.entity';

/**
 * Representaciones públicas de los recursos (lo que define el contrato OpenAPI).
 * Desacoplan la API del modelo de persistencia y evitan filtrar campos sensibles
 * (hash de contraseña, contraseña SMTP), algo que el backend original sí exponía.
 */
export const aUsuarioResumen = (u?: User | null) =>
  u ? { id: u.id, username: u.username, email: u.email, role: u.role } : null;

export const aUsuario = (u: User) => ({
  id: u.id,
  username: u.username,
  email: u.email,
  role: u.role,
  isActive: u.isActive,
  empresaId: u.empresaId ?? null,
});

export const aEmpresa = (e: Empresa) => ({
  id: e.id,
  razonSocial: e.razonSocial,
  ruc: e.ruc,
  telefono: e.telefono,
  correoContacto: e.correoContacto,
  logo: e.logo ?? null,
});

const iso = (d?: Date | null) => (d ? new Date(d).toISOString() : null);

export const aTicket = (t: Ticket) => ({
  id: t.id,
  title: t.title,
  description: t.description,
  status: t.status,
  prioridad: t.prioridad,
  categoria: t.categoria,
  tipo: t.tipo,
  empresaId: t.empresaId ?? null,
  createdAt: iso(t.createdAt)!,
  updatedAt: iso(t.updatedAt)!,
  startedAt: iso(t.startedAt),
  creator: aUsuarioResumen(t.creator),
  usuarioSolicitante: aUsuarioResumen(t.usuarioSolicitante),
  assignedTo: aUsuarioResumen(t.assignedTo),
  archivoNombre: t.archivoNombre ?? [],
  confirmadoPorUsuario: t.confirmadoPorUsuario,
  fechaConfirmacion: iso(t.fechaConfirmacion),
  rechazadoPorUsuario: t.rechazadoPorUsuario,
  fechaRechazo: iso(t.fechaRechazo),
  activoSerie: t.activoSerie ?? null,
  servicioCodigo: t.servicioCodigo ?? null,
  /** El SLA se muestra como un objeto de solo lectura; se define únicamente con PUT /tickets/{id}/sla. */
  sla: aSla(t),
});

/**
 * Representación del SLA de un ticket (subrecurso /tickets/{id}/sla). Los plazos pertenecen al
 * ticket; el subrecurso es la única vía para escribirlos, así no existen dos versiones del mismo dato.
 * semaforo: verde/amarillo/rojo según el tramo actual; vencido si pasó la fecha límite.
 */
export const aSla = (t: Ticket, ahora = new Date()) => {
  if (!t.slaTotalMinutos || !t.slaStartAt || !t.deadlineAt) return null;
  const ms = ahora.getTime();
  const vence = new Date(t.deadlineAt).getTime();
  const semaforo =
    ms > vence
      ? 'vencido'
      : t.slaGreenEndAt && ms <= new Date(t.slaGreenEndAt).getTime()
        ? 'verde'
        : t.slaYellowEndAt && ms <= new Date(t.slaYellowEndAt).getTime()
          ? 'amarillo'
          : 'rojo';
  return {
    totalMinutos: t.slaTotalMinutos,
    inicio: iso(t.slaStartAt)!,
    finVerde: iso(t.slaGreenEndAt),
    finAmarillo: iso(t.slaYellowEndAt),
    vencimiento: iso(t.deadlineAt)!,
    semaforo: semaforo as 'verde' | 'amarillo' | 'rojo' | 'vencido',
  };
};

export const aHistorial = (h: TicketHistory) => ({
  id: h.id,
  fecha: iso(h.fecha)!,
  actualizadoPor: aUsuarioResumen(h.actualizadoPor),
  statusAnterior: h.statusAnterior ?? null,
  statusNuevo: h.statusNuevo ?? null,
  prioridadAnterior: h.prioridadAnterior ?? null,
  prioridadNueva: h.prioridadNueva ?? null,
  mensaje: h.mensaje ?? null,
  adjuntoNombre: h.adjuntoNombre ?? [],
});

export const aNotificacion = (n: Notification) => ({
  id: n.id,
  message: n.message,
  type: n.type,
  read: n.isRead,
  createdAt: iso(n.createdAt)!,
  ticketId: n.ticketId ?? null,
});
