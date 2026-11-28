import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { enContextoSistema } from '../common/rls';
import { DataSource, EntityManager } from 'typeorm';
import type { Configuracion } from '../config/configuracion';
import { Empresa } from '../empresas/empresa.entity';
import { Notification } from '../notificaciones/notification.entity';
import { TicketHistory } from '../tickets/ticket-history.entity';
import { Categoria, Estado, Ticket } from '../tickets/ticket.entity';
import { User } from '../usuarios/user.entity';
import { EMPRESAS_DEMO, idKeycloakDemo, PASSWORD_DEMO, TICKETS_DEMO, TicketDemo, USUARIOS_DEMO } from './datos-demo';

const HORA = 3_600_000;

/**
 * Carga inicial de datos.
 * - SEED_DEMO=true y base vacía → datos ficticios de demostración.
 * - SEED_DEMO=false y base vacía → solo un super-admi definido por SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD.
 */
@Injectable()
export class SemillaService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Semilla');

  constructor(
    private readonly ds: DataSource,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    await enContextoSistema(() => this.iniciar());
  }

  private async iniciar() {
    const cfg = this.config.get<Configuracion>('app')!.semilla;
    if ((await this.ds.getRepository(User).count()) > 0) return;
    if (cfg.demo) {
      await this.sembrarDemo();
    } else if (cfg.superAdminEmail) {
      // La credencial se crea en Keycloak (cuenta con el atributo usuarioId = 1 y el rol super-admi).
      await this.ds.getRepository(User).save({
        username: 'Super Admin',
        email: cfg.superAdminEmail.toLowerCase(),
        role: 'super-admi',
        isActive: true,
      });
      this.logger.log(`Perfil super-admi creado: ${cfg.superAdminEmail}. Cree su cuenta en Keycloak con usuarioId=1.`);
    } else {
      this.logger.warn('La base está vacía. Defina SEED_DEMO=true o SUPERADMIN_EMAIL.');
    }
  }

  /** Borra todos los datos y vuelve a cargar la demostración (npm run seed:reset). */
  async reiniciarDemo() {
    await enContextoSistema(() => this.reiniciar());
  }

  private async reiniciar() {
    // El historial es inmutable: el vaciado solo se admite con esta marca y queda en el registro de PostgreSQL.
    await this.ds.transaction(async (m) => {
      await m.query("SELECT set_config('danyris.reinicio_demo', 'on', true)");
      await m.query(
        'TRUNCATE TABLE "notification", "ticket_history", "ticket", "user", "empresa" RESTART IDENTITY CASCADE',
      );
    });
    await this.sembrarDemo();
  }

  async sembrarDemo() {
    await this.ds.transaction(async (m) => {
      const empresas = new Map<string, Empresa>();
      for (const e of EMPRESAS_DEMO) {
        empresas.set(e.clave, await m.save(m.create(Empresa, { ...e, logo: null })));
      }
      const usuarios = new Map<string, User>();
      for (const u of USUARIOS_DEMO) {
        const creado = await m.save(
          m.create(User, {
            username: u.username,
            email: u.email,
            keycloakId: idKeycloakDemo(u.email),
            role: u.role,
            empresaId: empresas.get(u.empresa)!.id,
            isActive: true,
          }),
        );
        usuarios.set(u.email, creado);
      }
      for (const t of TICKETS_DEMO) await this.crearTicket(m, t, empresas, usuarios);
    });
    this.logger.log(
      `Datos de demostración cargados: ${EMPRESAS_DEMO.length} empresas, ${USUARIOS_DEMO.length} usuarios, ` +
        `${TICKETS_DEMO.length} tickets. Contraseña (en Keycloak): ${PASSWORD_DEMO} + TOTP (npm run totp -- <correo>).`,
    );
  }

  private async crearTicket(
    m: EntityManager,
    d: TicketDemo,
    empresas: Map<string, Empresa>,
    usuarios: Map<string, User>,
  ) {
    const creador = usuarios.get(d.creador)!;
    const admin = usuarios.get(d.admin)!;
    const ti = d.ti ? usuarios.get(d.ti)! : null;
    const t0 = Date.now() - d.diasAtras * 24 * HORA - 3 * HORA;
    const en = (horas: number) => new Date(Math.min(t0 + horas * HORA, Date.now() - 60_000));

    const pasos: { horas: number; actor: User; de?: Estado; a?: Estado; mensaje: string }[] = [
      { horas: 0, actor: creador, a: 'no iniciado', mensaje: 'Ticket registrado.' },
    ];
    const orden: Estado[] = ['no iniciado', 'asignado', 'en proceso', 'resuelto', 'completado'];
    const meta = orden.indexOf(d.estado);
    if (meta >= 1 && ti)
      pasos.push({ horas: 1, actor: admin, de: 'no iniciado', a: 'asignado', mensaje: `Asignado a ${ti.username}.` });
    if (meta >= 2 && ti)
      pasos.push({ horas: 3, actor: ti, de: 'asignado', a: 'en proceso', mensaje: 'Se inició el diagnóstico.' });
    if (d.reabierto && ti) {
      pasos.push({
        horas: 20,
        actor: ti,
        de: 'en proceso',
        a: 'resuelto',
        mensaje: 'Se corrigió la configuración del servidor de correo.',
      });
      pasos.push({
        horas: 30,
        actor: creador,
        de: 'resuelto',
        a: 'en proceso',
        mensaje: 'Resolución rechazada; el ticket se reabre. El problema persiste en algunos formularios.',
      });
    }
    if (meta >= 3 && ti)
      pasos.push({
        horas: 26,
        actor: ti,
        de: 'en proceso',
        a: 'resuelto',
        mensaje: 'Se aplicó la solución y se verificó con el usuario.',
      });
    if (meta >= 4 && ti) {
      pasos.push({ horas: 40, actor: creador, mensaje: 'Conformidad registrada. Todo funciona correctamente.' });
      pasos.push({ horas: 42, actor: ti, de: 'resuelto', a: 'completado', mensaje: 'Ticket cerrado.' });
    }

    const ultimo = pasos[pasos.length - 1];
    const estadoFinal = d.estado;
    const confirmado = d.estado === 'completado';

    const ticket = await m.save(
      m.create(Ticket, {
        title: d.title,
        description: d.description,
        tipo: d.tipo,
        categoria: d.categoria as Categoria,
        prioridad: d.prioridad,
        status: estadoFinal,
        empresaId: empresas.get(d.empresa)!.id,
        creatorId: creador.id,
        assignedToId: ti && meta >= 1 ? ti.id : null,
        archivoNombre: [],
        activoSerie: d.activoSerie ?? null,
        servicioCodigo: d.servicioCodigo ?? null,
        confirmadoPorUsuario: confirmado,
        fechaConfirmacion: confirmado ? en(40) : null,
        rechazadoPorUsuario: !!d.reabierto,
        fechaRechazo: d.reabierto ? en(30) : null,
        startedAt: meta >= 2 ? en(3) : null,
      }),
    );

    // El historial es inmutable (solo admite INSERT): la fecha de cada paso se fija al insertarlo.
    for (const p of pasos) {
      await m.insert(TicketHistory, {
        ticketId: ticket.id,
        actualizadoPorId: p.actor.id,
        statusAnterior: p.de ?? null,
        statusNuevo: p.a ?? null,
        prioridadNueva: p.horas === 0 ? d.prioridad : null,
        mensaje: p.mensaje,
        adjuntoNombre: [],
        fecha: en(p.horas),
      });
    }

    const sla = d.slaHoras
      ? {
          inicio: en(1),
          verde: new Date(en(1).getTime() + d.slaHoras * 0.6 * HORA),
          amarillo: new Date(en(1).getTime() + d.slaHoras * 0.9 * HORA),
          fin: new Date(en(1).getTime() + d.slaHoras * HORA),
        }
      : null;
    await m.query(
      `UPDATE "ticket" SET "createdAt" = $1, "updatedAt" = $2, "slaTotalMinutos" = $3, "slaStartAt" = $4,
       "slaGreenEndAt" = $5, "slaYellowEndAt" = $6, "deadlineAt" = $7 WHERE "id" = $8`,
      [
        en(0),
        en(ultimo.horas),
        d.slaHoras ? d.slaHoras * 60 : null,
        sla?.inicio ?? null,
        sla?.verde ?? null,
        sla?.amarillo ?? null,
        sla?.fin ?? null,
        ticket.id,
      ],
    );

    // Notificaciones de ejemplo para la campanita.
    if (ti && meta >= 1) {
      await m.save(
        m.create(Notification, {
          userId: ti.id,
          ticketId: ticket.id,
          type: 'ticket_assigned',
          message: `El Ticket #${ticket.id} fue asignado a ${ti.username}.`,
          isRead: d.diasAtras > 7,
        }),
      );
    }
    if (meta >= 3 && d.estado !== 'completado') {
      await m.save(
        m.create(Notification, {
          userId: creador.id,
          ticketId: ticket.id,
          type: 'status_changed',
          message: `El Ticket #${ticket.id} cambió de estado a "resuelto".`,
          isRead: false,
        }),
      );
    }
  }
}
