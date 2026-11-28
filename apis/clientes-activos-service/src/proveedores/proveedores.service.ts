import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { rucPermitido } from '../auth/alcance';
import type { UsuarioActual } from '../auth/usuario-actual';
import { Activo } from '../activos/activo.entity';
import { FiltroTextoDto, ProveedorActualizarDto, ProveedorCrearDto } from '../common/dtos';
import { aActivo, aProveedor } from '../common/presentacion';
import { PaginacionDto } from '../common/paginacion.dto';
import { Problemas } from '../common/problema';
import { Paginado } from '../common/respuesta';
import { Proveedor } from './proveedor.entity';

@Injectable()
export class ProveedoresService {
  constructor(
    @InjectRepository(Proveedor) private readonly repo: Repository<Proveedor>,
    @InjectRepository(Activo) private readonly activos: Repository<Activo>,
  ) {}

  /** Un cliente solo ve a los proveedores de sus propios equipos. */
  private alcance(qb: ReturnType<Repository<Proveedor>['createQueryBuilder']>, u: UsuarioActual) {
    const ruc = rucPermitido(u);
    if (ruc !== null) {
      qb.andWhere('EXISTS (SELECT 1 FROM activo a WHERE a."proveedorRuc" = p.ruc AND a."clienteRuc" = :ruc)', { ruc });
    }
    return qb;
  }

  async listar(u: UsuarioActual, f: FiltroTextoDto) {
    const qb = this.alcance(this.repo.createQueryBuilder('p').orderBy('p.razonSocial', 'ASC'), u);
    if (f.q) qb.andWhere('(p.razonSocial ILIKE :q OR p.ruc LIKE :q)', { q: `%${f.q}%` });
    const [items, total] = await qb.skip(f.offset).take(f.limit).getManyAndCount();
    return new Paginado(items.map(aProveedor), total, f.page, f.limit);
  }

  private async buscar(ruc: string, u: UsuarioActual) {
    const p = await this.alcance(this.repo.createQueryBuilder('p').where('p.ruc = :pruc', { pruc: ruc }), u).getOne();
    if (!p) throw Problemas.noEncontrado(`El proveedor ${ruc} no existe.`);
    return p;
  }

  async obtener(ruc: string, u: UsuarioActual) {
    return aProveedor(await this.buscar(ruc, u));
  }

  async activosDe(ruc: string, u: UsuarioActual, p: PaginacionDto) {
    await this.buscar(ruc, u);
    const qb = this.activos.createQueryBuilder('a').where('a.proveedorRuc = :ruc', { ruc }).orderBy('a.serie', 'ASC');
    const cliente = rucPermitido(u);
    if (cliente !== null) qb.andWhere('a.clienteRuc = :cliente', { cliente });
    const [items, total] = await qb.skip(p.offset).take(p.limit).getManyAndCount();
    return new Paginado(items.map(aActivo), total, p.page, p.limit);
  }

  async crear(dto: ProveedorCrearDto) {
    if (await this.repo.exists({ where: { ruc: dto.ruc } })) {
      throw Problemas.duplicado(`Ya existe un proveedor con RUC ${dto.ruc}.`);
    }
    return aProveedor(await this.repo.save(this.repo.create(dto)));
  }

  async actualizar(ruc: string, dto: ProveedorActualizarDto, u: UsuarioActual) {
    if (Object.keys(dto).length === 0) throw Problemas.validacion('Debe enviar al menos un campo para actualizar.');
    const p = await this.buscar(ruc, u);
    Object.assign(p, dto);
    return aProveedor(await this.repo.save(p));
  }

  async eliminar(ruc: string, u: UsuarioActual) {
    await this.buscar(ruc, u);
    const n = await this.activos.count({ where: { proveedorRuc: ruc } });
    if (n > 0) throw Problemas.conflicto(`El proveedor ${ruc} tiene ${n} equipo(s) asociados; no puede eliminarse.`);
    await this.repo.delete({ ruc });
  }
}
