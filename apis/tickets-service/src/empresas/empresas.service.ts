import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import type { UsuarioActual } from '../auth/usuario-actual';
import { aEmpresa, aUsuario } from '../common/presentacion';
import { Problemas } from '../common/problema';
import { KeycloakService } from '../identidad/keycloak.service';
import { Paginado } from '../common/respuesta';
import { User } from '../usuarios/user.entity';
import { Empresa } from './empresa.entity';
import { EmpresaActualizarDto, EmpresaCrearDto, FiltroEmpresasDto } from './empresas.dto';

@Injectable()
export class EmpresasService {
  constructor(
    @InjectRepository(Empresa) private readonly repo: Repository<Empresa>,
    private readonly ds: DataSource,
    private readonly identidad: KeycloakService,
  ) {}

  async listar(f: FiltroEmpresasDto) {
    const qb = this.repo.createQueryBuilder('e').orderBy('e.razonSocial', 'ASC');
    if (f.q) qb.where('(e.razonSocial ILIKE :q OR e.ruc LIKE :q)', { q: `%${f.q}%` });
    const [items, total] = await qb.skip(f.offset).take(f.limit).getManyAndCount();
    return new Paginado(items.map(aEmpresa), total, f.page, f.limit);
  }

  async obtener(id: number, u: UsuarioActual) {
    // Fuera de su empresa → 404 (no se revela la existencia del recurso).
    if (u.role !== 'super-admi' && u.empresaId !== id) {
      throw Problemas.noEncontrado(`La empresa ${id} no existe.`);
    }
    const e = await this.repo.findOne({ where: { id } });
    if (!e) throw Problemas.noEncontrado(`La empresa ${id} no existe.`);
    return aEmpresa(e);
  }

  /** Crea la empresa y su administrador en una sola transacción. */
  async crear(dto: EmpresaCrearDto) {
    return this.ds.transaction(async (m) => {
      if (await m.exists(Empresa, { where: { ruc: dto.ruc } })) {
        throw Problemas.duplicado(`Ya existe una empresa con RUC ${dto.ruc}.`);
      }
      const correo = dto.admin.email.toLowerCase();
      if (await m.exists(User, { where: { email: correo } })) {
        throw Problemas.duplicado(`El correo ${correo} ya está registrado.`);
      }
      if (await m.exists(User, { where: { username: dto.admin.username } })) {
        throw Problemas.duplicado(`El nombre de usuario ${dto.admin.username} ya está registrado.`);
      }
      const empresa = await m.save(
        m.create(Empresa, {
          razonSocial: dto.razonSocial,
          ruc: dto.ruc,
          telefono: dto.telefono,
          correoContacto: dto.correoContacto,
          logo: dto.logo ?? null,
        }),
      );
      const admin = await m.save(
        m.create(User, {
          username: dto.admin.username,
          email: correo,
          smtpPassword: dto.admin.smtpPassword ?? null,
          role: 'admin',
          empresaId: empresa.id,
          isActive: true,
        }),
      );
      // La cuenta del administrador se crea en Keycloak (contraseña temporal + TOTP obligatorio).
      if (this.identidad.habilitado) {
        admin.keycloakId = await this.identidad.crear(
          {
            usuarioId: admin.id,
            username: admin.username,
            email: correo,
            role: 'admin',
            empresaId: empresa.id,
            empresaRuc: empresa.ruc,
            activo: true,
          },
          dto.admin.password,
        );
        await m.update(User, { id: admin.id }, { keycloakId: admin.keycloakId });
      }
      return { empresa: aEmpresa(empresa), admin: aUsuario(admin) };
    });
  }

  async actualizar(id: number, dto: EmpresaActualizarDto) {
    if (Object.keys(dto).length === 0) throw Problemas.validacion('Debe enviar al menos un campo para actualizar.');
    const e = await this.repo.findOne({ where: { id } });
    if (!e) throw Problemas.noEncontrado(`La empresa ${id} no existe.`);
    Object.assign(e, dto);
    return aEmpresa(await this.repo.save(e));
  }
}
