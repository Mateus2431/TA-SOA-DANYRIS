import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, Repository } from 'typeorm';
import type { UsuarioActual } from '../auth/usuario-actual';
import { CorreoService } from '../correo/correo.service';
import { userBienvenida } from '../correo/plantillas/users';
import { aUsuario } from '../common/presentacion';
import { Problemas } from '../common/problema';
import { KeycloakService } from '../identidad/keycloak.service';
import { Empresa } from '../empresas/empresa.entity';
import { Paginado } from '../common/respuesta';
import { User } from './user.entity';
import { FiltroUsuariosDto, UsuarioActualizarDto, UsuarioCrearDto } from './usuarios.dto';

@Injectable()
export class UsuariosService {
  constructor(
    @InjectRepository(User) private readonly repo: Repository<User>,
    private readonly correo: CorreoService,
    private readonly identidad: KeycloakService,
    private readonly ds: DataSource,
  ) {}

  private async cuenta(u: User) {
    const empresa = u.empresaId ? await this.ds.getRepository(Empresa).findOne({ where: { id: u.empresaId } }) : null;
    return {
      usuarioId: u.id,
      username: u.username,
      email: u.email,
      role: u.role,
      empresaId: u.empresaId ?? null,
      empresaRuc: empresa?.ruc ?? null,
      activo: u.isActive,
    };
  }

  /** Lista siempre acotada a la empresa del usuario autenticado (aislamiento multiempresa). */
  async listar(u: UsuarioActual, f: FiltroUsuariosDto) {
    const qb = this.repo
      .createQueryBuilder('u')
      .where('u.empresaId = :empresaId', { empresaId: u.empresaId })
      .orderBy('u.username', 'ASC');
    if (f.role) qb.andWhere('u.role = :role', { role: f.role });
    if (f.isActive !== undefined) qb.andWhere('u.isActive = :activo', { activo: f.isActive });
    if (f.q) qb.andWhere('(u.username ILIKE :q OR u.email ILIKE :q)', { q: `%${f.q}%` });
    const [items, total] = await qb.skip(f.offset).take(f.limit).getManyAndCount();
    return new Paginado(items.map(aUsuario), total, f.page, f.limit);
  }

  private async buscarVisible(id: number, u: UsuarioActual) {
    const usuario = await this.repo.findOne({ where: { id } });
    const visible =
      usuario &&
      (usuario.id === u.id || (['admin', 'super-admi', 'ti'].includes(u.role) && usuario.empresaId === u.empresaId));
    if (!visible) throw Problemas.noEncontrado(`El usuario ${id} no existe.`);
    return usuario;
  }

  async obtener(id: number, u: UsuarioActual) {
    return aUsuario(await this.buscarVisible(id, u));
  }

  /**
   * Alta (procedimiento de la Tabla 46): se registra el perfil y se crea la cuenta en Keycloak con
   * contraseña temporal y TOTP obligatorio, en la misma transacción (si Keycloak falla, no queda nada).
   */
  async crear(u: UsuarioActual, dto: UsuarioCrearDto) {
    if (!u.empresaId) throw Problemas.noProcesable('Su usuario no tiene una empresa asociada.');
    const email = dto.email.toLowerCase();
    await this.verificarUnicos(email, dto.username);
    const nuevo = await this.ds.transaction(async (m) => {
      const creado = await m.save(
        m.create(User, { username: dto.username, email, role: dto.role, empresaId: u.empresaId, isActive: true }),
      );
      if (this.identidad.habilitado) {
        creado.keycloakId = await this.identidad.crear(await this.cuenta(creado), dto.password);
        await m.update(User, { id: creado.id }, { keycloakId: creado.keycloakId });
      }
      return creado;
    });
    this.correo.enviar(
      u.empresaId,
      [nuevo.email],
      'Bienvenido(a) - Acceso al Sistema de Tickets',
      userBienvenida({ nombre: nuevo.username, email: nuevo.email, passwordTemporal: dto.password }),
    );
    return aUsuario(nuevo);
  }

  async actualizar(id: number, u: UsuarioActual, dto: UsuarioActualizarDto) {
    if (Object.keys(dto).length === 0) throw Problemas.validacion('Debe enviar al menos un campo para actualizar.');
    const usuario = await this.buscarVisible(id, u);
    if (usuario.empresaId !== u.empresaId && u.role !== 'super-admi') {
      throw Problemas.noEncontrado(`El usuario ${id} no existe.`);
    }
    if (usuario.role === 'super-admi' && u.role !== 'super-admi') {
      throw Problemas.sinPermiso('Solo un super-admi puede modificar a otro super-admi.');
    }
    if (dto.role === 'super-admi' && u.role !== 'super-admi') {
      throw Problemas.sinPermiso('Solo un super-admi puede otorgar el rol super-admi.');
    }
    if (usuario.id === u.id && dto.isActive === false) {
      throw Problemas.conflicto('No puedes deshabilitar tu propia cuenta.');
    }
    const pierdeSuper =
      usuario.role === 'super-admi' && ((dto.role && dto.role !== 'super-admi') || dto.isActive === false);
    if (pierdeSuper && (await this.repo.count({ where: { role: 'super-admi', isActive: true } })) <= 1) {
      throw Problemas.conflicto('No se puede degradar ni deshabilitar al único super-admi del sistema.');
    }

    if (dto.email) dto.email = dto.email.toLowerCase();
    await this.verificarUnicos(dto.email, dto.username, usuario.id);
    const { password, ...perfil } = dto;
    const correoAnterior = usuario.email;
    Object.assign(usuario, perfil);
    // Cambio de funciones o baja (Tabla 46): el perfil y la cuenta de Keycloak cambian juntos.
    // Al deshabilitar, Keycloak cierra las sesiones y revoca los tokens de actualización.
    const guardado = await this.ds.transaction(async (m) => {
      const g = await m.save(usuario);
      if (this.identidad.habilitado) {
        const id = await this.identidad.buscarId(usuario.keycloakId, correoAnterior);
        if (!id)
          throw Problemas.servicioNoDisponible(`La cuenta ${correoAnterior} no existe en el proveedor de identidad.`);
        await this.identidad.actualizar(id, await this.cuenta(g));
        if (password) await this.identidad.restablecerPassword(id, password);
        if (usuario.keycloakId !== id) await m.update(User, { id: g.id }, { keycloakId: id });
      }
      return g;
    });
    return aUsuario(guardado);
  }

  async eliminar(id: number, u: UsuarioActual) {
    const usuario = await this.buscarVisible(id, u);
    if (usuario.empresaId !== u.empresaId) throw Problemas.noEncontrado(`El usuario ${id} no existe.`);
    if (usuario.id === u.id) throw Problemas.conflicto('No puedes eliminar tu propia cuenta.');
    if (usuario.role === 'super-admi' && u.role !== 'super-admi') {
      throw Problemas.sinPermiso('Solo un super-admi puede eliminar a otro super-admi.');
    }
    // Si tiene tickets o historial, la BD rechaza el borrado (23503) y el filtro responde 409;
    // en ese caso corresponde deshabilitarlo (PATCH isActive=false) en lugar de eliminarlo.
    await this.ds.transaction(async (m) => {
      await m.delete(User, { id });
      if (this.identidad.habilitado) {
        const kc = await this.identidad.buscarId(usuario.keycloakId, usuario.email);
        if (kc) await this.identidad.eliminar(kc);
      }
    });
  }

  private async verificarUnicos(email?: string, username?: string, excluirId?: number) {
    const otro = excluirId ? { id: Not(excluirId) } : {};
    if (email && (await this.repo.exist({ where: { email, ...otro } }))) {
      throw Problemas.duplicado(`El correo ${email} ya está registrado.`);
    }
    if (username && (await this.repo.exist({ where: { username, ...otro } }))) {
      throw Problemas.duplicado(`El nombre de usuario ${username} ya está registrado.`);
    }
  }
}
