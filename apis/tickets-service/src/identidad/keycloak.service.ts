import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Problemas } from '../common/problema';
import type { Configuracion } from '../config/configuracion';
import type { Rol } from '../auth/usuario-actual';

/** Datos de la cuenta que el Servicio de Tickets mantiene sincronizados en Keycloak. */
export interface CuentaIdentidad {
  usuarioId: number;
  username: string;
  email: string;
  role: Rol;
  empresaId: number | null;
  empresaRuc: string | null;
  activo: boolean;
}

const ROLES_APP: Rol[] = ['super-admi', 'admin', 'ti', 'user'];

/**
 * Cliente de la API de administración de Keycloak (controles 5.16, 5.18 y 8.5).
 *
 * Keycloak es el único proveedor de identidad: guarda las contraseñas (Argon2) y el segundo factor.
 * El Servicio de Tickets sigue siendo dueño del perfil (nombre, rol, empresa) y, cuando un administrador
 * crea, modifica, deshabilita o elimina un usuario, replica el cambio en Keycloak con su cuenta de servicio
 * (cliente "danyris-tickets-admin", solo con manage-users/view-users/query-users del realm).
 *
 * Las cuentas nuevas reciben una contraseña temporal y las acciones obligatorias UPDATE_PASSWORD y
 * CONFIGURE_TOTP: en su primer ingreso definen su propia contraseña (política del realm) y su TOTP.
 * Si Keycloak no responde, la operación se rechaza (503) y la base no queda a medias.
 */
@Injectable()
export class KeycloakService {
  private readonly logger = new Logger('Keycloak');
  private readonly cfg: Configuracion['keycloak'];
  private tokenAdmin?: { valor: string; vence: number };

  constructor(config: ConfigService) {
    this.cfg = config.get<Configuracion>('app')!.keycloak;
  }

  get habilitado() {
    return this.cfg.habilitado;
  }

  private get base() {
    return `${this.cfg.url}/admin/realms/${this.cfg.realm}`;
  }

  /** Token de la cuenta de servicio (client credentials), reutilizado hasta 30 s antes de vencer. */
  private async token(): Promise<string> {
    if (this.tokenAdmin && this.tokenAdmin.vence > Date.now() + 30_000) return this.tokenAdmin.valor;
    const r = await this.llamar(`${this.cfg.url}/realms/${this.cfg.realm}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: this.cfg.clienteId,
        client_secret: this.cfg.clienteSecreto,
      }).toString(),
    });
    if (!r.ok) throw this.falla(`la cuenta de servicio no pudo autenticarse (${r.status})`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    this.tokenAdmin = { valor: j.access_token, vence: Date.now() + j.expires_in * 1000 };
    return j.access_token;
  }

  private async llamar(url: string, init: RequestInit) {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(this.cfg.timeoutMs) });
    } catch (e) {
      throw this.falla((e as Error).name === 'TimeoutError' ? 'no respondió a tiempo' : 'no está disponible');
    }
  }

  private async admin(ruta: string, init: RequestInit = {}, reintento = true): Promise<Response> {
    const r = await this.llamar(`${this.base}${ruta}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${await this.token()}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
    // Token de la cuenta de servicio revocado o rotado: se descarta y se reintenta una vez.
    if (r.status === 401 && reintento) {
      this.tokenAdmin = undefined;
      return this.admin(ruta, init, false);
    }
    return r;
  }

  private falla(motivo: string) {
    this.logger.warn(`Keycloak ${motivo}`);
    return Problemas.servicioNoDisponible(`No se pudo sincronizar la cuenta con el proveedor de identidad: ${motivo}.`);
  }

  private representacion(c: CuentaIdentidad) {
    const [nombre, ...resto] = c.username.trim().split(/\s+/);
    return {
      username: c.email,
      email: c.email,
      emailVerified: true,
      enabled: c.activo,
      firstName: nombre,
      lastName: resto.join(' ') || '-',
      attributes: {
        usuarioId: [String(c.usuarioId)],
        empresaId: c.empresaId ? [String(c.empresaId)] : [],
        empresaRuc: c.empresaRuc ? [c.empresaRuc] : [],
      },
    };
  }

  /** Crea la cuenta con contraseña temporal y TOTP obligatorio. Devuelve el id de Keycloak. */
  async crear(c: CuentaIdentidad, passwordTemporal: string): Promise<string> {
    const r = await this.admin('/users', {
      method: 'POST',
      body: JSON.stringify({
        ...this.representacion(c),
        requiredActions: ['UPDATE_PASSWORD', 'CONFIGURE_TOTP'],
        credentials: [{ type: 'password', value: passwordTemporal, temporary: true }],
      }),
    });
    if (r.status === 409)
      throw Problemas.duplicado(`Ya existe una cuenta con el correo ${c.email} en el proveedor de identidad.`);
    if (r.status === 400) {
      const j = (await r.json().catch(() => ({}))) as { errorMessage?: string; error_description?: string };
      throw Problemas.noProcesable(
        `La contraseña temporal no cumple la política: ${j.errorMessage ?? j.error_description ?? 'mínimo 12 caracteres y no puede ser una contraseña común'}.`,
        [{ campo: 'password', mensaje: 'no cumple la política de contraseñas de Keycloak' }],
      );
    }
    if (r.status !== 201) throw this.falla(`rechazó la creación (${r.status})`);
    const id = r.headers.get('location')!.split('/').pop()!;
    await this.asignarRol(id, c.role);
    return id;
  }

  /** Busca la cuenta por id de Keycloak o, si no se tiene, por correo. */
  async buscarId(keycloakId: string | null, email: string): Promise<string | null> {
    if (keycloakId) {
      const r = await this.admin(`/users/${keycloakId}`);
      if (r.ok) return keycloakId;
    }
    const r = await this.admin(`/users?email=${encodeURIComponent(email)}&exact=true`);
    if (!r.ok) throw this.falla(`no respondió a la búsqueda (${r.status})`);
    const lista = (await r.json()) as { id: string }[];
    return lista[0]?.id ?? null;
  }

  /** Replica el perfil (nombre, correo, empresa, estado) y el rol. */
  async actualizar(id: string, c: CuentaIdentidad) {
    const r = await this.admin(`/users/${id}`, { method: 'PUT', body: JSON.stringify(this.representacion(c)) });
    if (r.status === 409)
      throw Problemas.duplicado(`Ya existe una cuenta con el correo ${c.email} en el proveedor de identidad.`);
    if (!r.ok) throw this.falla(`rechazó la actualización (${r.status})`);
    await this.asignarRol(id, c.role);
    // Deshabilitar una cuenta también cierra sus sesiones y revoca sus tokens de actualización (control 5.18).
    if (!c.activo) await this.admin(`/users/${id}/logout`, { method: 'POST' });
  }

  /** Restablece la contraseña como temporal: Keycloak pedirá cambiarla en el siguiente ingreso. */
  async restablecerPassword(id: string, passwordTemporal: string) {
    const r = await this.admin(`/users/${id}/reset-password`, {
      method: 'PUT',
      body: JSON.stringify({ type: 'password', value: passwordTemporal, temporary: true }),
    });
    if (r.status === 400) {
      throw Problemas.noProcesable('La contraseña temporal no cumple la política de contraseñas.', [
        { campo: 'password', mensaje: 'no cumple la política de contraseñas de Keycloak' },
      ]);
    }
    if (!r.ok) throw this.falla(`rechazó el cambio de contraseña (${r.status})`);
  }

  async eliminar(id: string) {
    const r = await this.admin(`/users/${id}`, { method: 'DELETE' });
    if (!r.ok && r.status !== 404) throw this.falla(`rechazó la eliminación (${r.status})`);
  }

  /** Deja a la cuenta con un único rol de la aplicación. */
  private async asignarRol(id: string, rol: Rol) {
    const actuales = await this.admin(`/users/${id}/role-mappings/realm`);
    if (!actuales.ok) throw this.falla(`no devolvió los roles (${actuales.status})`);
    const lista = ((await actuales.json()) as { id: string; name: string }[]).filter((r) =>
      ROLES_APP.includes(r.name as Rol),
    );
    const sobran = lista.filter((r) => r.name !== rol);
    if (sobran.length) {
      await this.admin(`/users/${id}/role-mappings/realm`, { method: 'DELETE', body: JSON.stringify(sobran) });
    }
    if (!lista.some((r) => r.name === rol)) {
      const def = await this.admin(`/roles/${encodeURIComponent(rol)}`);
      if (!def.ok) throw this.falla(`no tiene el rol ${rol} (${def.status})`);
      const r = await this.admin(`/users/${id}/role-mappings/realm`, {
        method: 'POST',
        body: JSON.stringify([await def.json()]),
      });
      if (!r.ok) throw this.falla(`no asignó el rol (${r.status})`);
    }
  }
}
