import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { rucPermitido, verificarRuc } from '../auth/alcance';
import type { UsuarioActual } from '../auth/usuario-actual';
import { Activo } from '../activos/activo.entity';
import { ClienteActualizarDto, ClienteCrearDto, FiltroTextoDto } from '../common/dtos';
import { PaginacionDto } from '../common/paginacion.dto';
import { aActivo, aCliente, aServicio } from '../common/presentacion';
import { Problemas } from '../common/problema';
import { Paginado } from '../common/respuesta';
import { Servicio } from '../servicios/servicio.entity';
import { Cliente } from './cliente.entity';

@Injectable()
export class ClientesService {
  constructor(
    @InjectRepository(Cliente) private readonly repo: Repository<Cliente>,
    @InjectRepository(Activo) private readonly activos: Repository<Activo>,
    @InjectRepository(Servicio) private readonly servicios: Repository<Servicio>,
  ) {}

  async listar(u: UsuarioActual, f: FiltroTextoDto) {
    const qb = this.repo.createQueryBuilder('c').orderBy('c.razonSocial', 'ASC');
    const ruc = rucPermitido(u);
    if (ruc !== null) qb.andWhere('c.ruc = :ruc', { ruc });
    if (f.q) qb.andWhere('(c.razonSocial ILIKE :q OR c.ruc LIKE :q)', { q: `%${f.q}%` });
    const [items, total] = await qb.skip(f.offset).take(f.limit).getManyAndCount();
    return new Paginado(items.map(aCliente), total, f.page, f.limit);
  }

  async buscar(ruc: string, u: UsuarioActual) {
    verificarRuc(u, ruc, `El cliente ${ruc}`);
    const c = await this.repo.findOne({ where: { ruc } });
    if (!c) throw Problemas.noEncontrado(`El cliente ${ruc} no existe.`);
    return c;
  }

  async obtener(ruc: string, u: UsuarioActual) {
    return aCliente(await this.buscar(ruc, u));
  }

  async crear(dto: ClienteCrearDto) {
    if (await this.repo.exists({ where: { ruc: dto.ruc } })) {
      throw Problemas.duplicado(`Ya existe un cliente con RUC ${dto.ruc}.`);
    }
    return aCliente(await this.repo.save(this.repo.create(dto)));
  }

  async actualizar(ruc: string, dto: ClienteActualizarDto, u: UsuarioActual) {
    if (Object.keys(dto).length === 0) throw Problemas.validacion('Debe enviar al menos un campo para actualizar.');
    const c = await this.buscar(ruc, u);
    Object.assign(c, dto);
    return aCliente(await this.repo.save(c));
  }

  async eliminar(ruc: string, u: UsuarioActual) {
    await this.buscar(ruc, u);
    const [na, ns] = await Promise.all([
      this.activos.count({ where: { clienteRuc: ruc } }),
      this.servicios.count({ where: { clienteRuc: ruc } }),
    ]);
    if (na + ns > 0) {
      throw Problemas.conflicto(
        `El cliente ${ruc} tiene ${na} equipo(s) y ${ns} servicio(s) registrados; no puede eliminarse.`,
      );
    }
    await this.repo.delete({ ruc });
  }

  async activosDe(ruc: string, u: UsuarioActual, p: PaginacionDto) {
    await this.buscar(ruc, u);
    const [items, total] = await this.activos.findAndCount({
      where: { clienteRuc: ruc },
      order: { serie: 'ASC' },
      skip: p.offset,
      take: p.limit,
    });
    return new Paginado(items.map(aActivo), total, p.page, p.limit);
  }

  async serviciosDe(ruc: string, u: UsuarioActual, p: PaginacionDto) {
    await this.buscar(ruc, u);
    const [items, total] = await this.servicios.findAndCount({
      where: { clienteRuc: ruc },
      order: { codigo: 'ASC' },
      skip: p.offset,
      take: p.limit,
    });
    return new Paginado(items.map(aServicio), total, p.page, p.limit);
  }
}
