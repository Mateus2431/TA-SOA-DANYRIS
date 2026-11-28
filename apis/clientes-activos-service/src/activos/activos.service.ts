import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { rucPermitido, verificarRuc } from '../auth/alcance';
import type { UsuarioActual } from '../auth/usuario-actual';
import { Cliente } from '../clientes/cliente.entity';
import { ActivoActualizarDto, ActivoCrearDto, FiltroActivosDto } from '../common/dtos';
import { aActivo } from '../common/presentacion';
import { Problemas } from '../common/problema';
import { Paginado } from '../common/respuesta';
import { Proveedor } from '../proveedores/proveedor.entity';
import { Activo } from './activo.entity';

@Injectable()
export class ActivosService {
  constructor(
    @InjectRepository(Activo) private readonly repo: Repository<Activo>,
    @InjectRepository(Cliente) private readonly clientes: Repository<Cliente>,
    @InjectRepository(Proveedor) private readonly proveedores: Repository<Proveedor>,
  ) {}

  async listar(u: UsuarioActual, f: FiltroActivosDto) {
    const qb = this.repo.createQueryBuilder('a').orderBy('a.serie', 'ASC');
    const ruc = rucPermitido(u);
    if (ruc !== null) qb.andWhere('a.clienteRuc = :ruc', { ruc });
    if (f.clienteRuc) qb.andWhere('a.clienteRuc = :cliente', { cliente: f.clienteRuc });
    if (f.proveedorRuc) qb.andWhere('a.proveedorRuc = :prov', { prov: f.proveedorRuc });
    if (f.tipo) qb.andWhere('a.tipo = :tipo', { tipo: f.tipo });
    if (f.marca) qb.andWhere('a.marca ILIKE :marca', { marca: f.marca });
    if (f.q) qb.andWhere('(a.serie ILIKE :q OR a.marca ILIKE :q OR a.modelo ILIKE :q)', { q: `%${f.q}%` });
    const [items, total] = await qb.skip(f.offset).take(f.limit).getManyAndCount();
    return new Paginado(items.map(aActivo), total, f.page, f.limit);
  }

  /** Busca un equipo visible para el usuario (otro cliente → 404). */
  async buscar(serie: string, u: UsuarioActual) {
    const a = await this.repo.findOne({ where: { serie } });
    if (!a) throw Problemas.noEncontrado(`El equipo ${serie} no existe.`);
    verificarRuc(u, a.clienteRuc, `El equipo ${serie}`);
    return a;
  }

  async obtener(serie: string, u: UsuarioActual) {
    return aActivo(await this.buscar(serie, u));
  }

  async crear(dto: ActivoCrearDto) {
    if (await this.repo.exists({ where: { serie: dto.serie } })) {
      throw Problemas.duplicado(`Ya existe un equipo con número de serie ${dto.serie}.`);
    }
    await this.verificarReferencias(dto.clienteRuc, dto.proveedorRuc);
    return aActivo(await this.repo.save(this.repo.create(dto)));
  }

  async actualizar(serie: string, dto: ActivoActualizarDto, u: UsuarioActual) {
    if (Object.keys(dto).length === 0) throw Problemas.validacion('Debe enviar al menos un campo para actualizar.');
    const a = await this.buscar(serie, u);
    await this.verificarReferencias(dto.clienteRuc, dto.proveedorRuc ?? undefined);
    Object.assign(a, dto);
    return aActivo(await this.repo.save(a));
  }

  async eliminar(serie: string, u: UsuarioActual) {
    await this.buscar(serie, u);
    await this.repo.delete({ serie }); // las garantías del equipo se eliminan en cascada
  }

  async verificarReferencias(clienteRuc?: string, proveedorRuc?: string) {
    if (clienteRuc && !(await this.clientes.exists({ where: { ruc: clienteRuc } }))) {
      throw Problemas.noProcesable(`El cliente ${clienteRuc} no existe.`, [
        { campo: 'clienteRuc', mensaje: 'no existe' },
      ]);
    }
    if (proveedorRuc && !(await this.proveedores.exists({ where: { ruc: proveedorRuc } }))) {
      throw Problemas.noProcesable(`El proveedor ${proveedorRuc} no existe.`, [
        { campo: 'proveedorRuc', mensaje: 'no existe' },
      ]);
    }
  }
}
