import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { rucPermitido, verificarRuc } from '../auth/alcance';
import type { UsuarioActual } from '../auth/usuario-actual';
import { Cliente } from '../clientes/cliente.entity';
import { FiltroServiciosDto, ServicioActualizarDto, ServicioCrearDto } from '../common/dtos';
import { aServicio } from '../common/presentacion';
import { Problemas } from '../common/problema';
import { Paginado } from '../common/respuesta';
import { Servicio } from './servicio.entity';

@Injectable()
export class ServiciosService {
  constructor(
    @InjectRepository(Servicio) private readonly repo: Repository<Servicio>,
    @InjectRepository(Cliente) private readonly clientes: Repository<Cliente>,
  ) {}

  async listar(u: UsuarioActual, f: FiltroServiciosDto) {
    const qb = this.repo.createQueryBuilder('s').orderBy('s.codigo', 'ASC');
    const ruc = rucPermitido(u);
    if (ruc !== null) qb.andWhere('s.clienteRuc = :ruc', { ruc });
    if (f.clienteRuc) qb.andWhere('s.clienteRuc = :cliente', { cliente: f.clienteRuc });
    if (f.tipo) qb.andWhere('s.tipo = :tipo', { tipo: f.tipo });
    if (f.estado) qb.andWhere('s.estado = :estado', { estado: f.estado });
    if (f.q) qb.andWhere('(s.codigo ILIKE :q OR s.nombre ILIKE :q)', { q: `%${f.q}%` });
    const [items, total] = await qb.skip(f.offset).take(f.limit).getManyAndCount();
    return new Paginado(items.map(aServicio), total, f.page, f.limit);
  }

  async buscar(codigo: string, u: UsuarioActual) {
    const s = await this.repo.findOne({ where: { codigo } });
    if (!s) throw Problemas.noEncontrado(`El servicio ${codigo} no existe.`);
    verificarRuc(u, s.clienteRuc, `El servicio ${codigo}`);
    return s;
  }

  async obtener(codigo: string, u: UsuarioActual) {
    return aServicio(await this.buscar(codigo, u));
  }

  async crear(dto: ServicioCrearDto) {
    if (await this.repo.exists({ where: { codigo: dto.codigo } })) {
      throw Problemas.duplicado(`Ya existe un servicio con código ${dto.codigo}.`);
    }
    if (!(await this.clientes.exists({ where: { ruc: dto.clienteRuc } }))) {
      throw Problemas.noProcesable(`El cliente ${dto.clienteRuc} no existe.`, [
        { campo: 'clienteRuc', mensaje: 'no existe' },
      ]);
    }
    this.validarFechas(dto.fechaInicio, dto.fechaFin);
    return aServicio(await this.repo.save(this.repo.create(dto)));
  }

  async actualizar(codigo: string, dto: ServicioActualizarDto, u: UsuarioActual) {
    if (Object.keys(dto).length === 0) throw Problemas.validacion('Debe enviar al menos un campo para actualizar.');
    const s = await this.buscar(codigo, u);
    this.validarFechas(dto.fechaInicio ?? s.fechaInicio, dto.fechaFin === undefined ? s.fechaFin : dto.fechaFin);
    Object.assign(s, dto);
    return aServicio(await this.repo.save(s));
  }

  async eliminar(codigo: string, u: UsuarioActual) {
    await this.buscar(codigo, u);
    await this.repo.delete({ codigo });
  }

  private validarFechas(inicio: string, fin?: string | null) {
    if (fin && fin < inicio) {
      throw Problemas.validacion('fechaFin no puede ser anterior a fechaInicio.', [
        { campo: 'fechaFin', mensaje: 'no puede ser anterior a fechaInicio' },
      ]);
    }
  }
}
