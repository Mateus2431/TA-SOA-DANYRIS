import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsDateString, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { Repository } from 'typeorm';
import { rucPermitido } from '../auth/alcance';
import type { UsuarioActual } from '../auth/usuario-actual';
import { Activo } from '../activos/activo.entity';
import { GarantiaActualizarDto, GarantiaCrearDto } from '../common/dtos';
import { diasEntre, hoyLima, sumarDias } from '../common/fechas';
import { PaginacionDto } from '../common/paginacion.dto';
import { aGarantia } from '../common/presentacion';
import { Problemas } from '../common/problema';
import { Paginado } from '../common/respuesta';
import { AMayusculas } from '../common/validacion';
import { Servicio } from '../servicios/servicio.entity';
import { Garantia } from './garantia.entity';

export class FiltroGarantiasDto extends PaginacionDto {
  @IsOptional() @AMayusculas() @IsString() @MaxLength(40) activoSerie?: string;
  @IsOptional() @AMayusculas() @IsString() @MaxLength(20) servicioCodigo?: string;
  @IsOptional() @Matches(/^\d{11}$/, { message: 'debe tener 11 dígitos' }) clienteRuc?: string;
  @IsOptional() @IsDateString({ strict: true }) vigentesAl?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) porVencerEnDias?: number;
}

export type TipoRecurso = 'ACTIVO' | 'SERVICIO';

@Injectable()
export class GarantiasService {
  constructor(
    @InjectRepository(Garantia) private readonly repo: Repository<Garantia>,
    @InjectRepository(Activo) private readonly activos: Repository<Activo>,
    @InjectRepository(Servicio) private readonly servicios: Repository<Servicio>,
  ) {}

  private base(u: UsuarioActual) {
    const qb = this.repo.createQueryBuilder('g').leftJoin('g.activo', 'a').leftJoin('g.servicio', 's');
    const ruc = rucPermitido(u);
    if (ruc !== null) qb.andWhere('(a.clienteRuc = :ruc OR s.clienteRuc = :ruc)', { ruc });
    return qb;
  }

  async listar(u: UsuarioActual, f: FiltroGarantiasDto) {
    const qb = this.base(u).orderBy('g.fechaFin', 'ASC').addOrderBy('g.id', 'ASC');
    if (f.activoSerie) qb.andWhere('g.activoSerie = :serie', { serie: f.activoSerie });
    if (f.servicioCodigo) qb.andWhere('g.servicioCodigo = :codigo', { codigo: f.servicioCodigo });
    if (f.clienteRuc) qb.andWhere('(a.clienteRuc = :cli OR s.clienteRuc = :cli)', { cli: f.clienteRuc });
    if (f.vigentesAl) qb.andWhere(':al BETWEEN g.fechaInicio AND g.fechaFin', { al: f.vigentesAl });
    if (f.porVencerEnDias) {
      const hoy = hoyLima();
      qb.andWhere('g.fechaInicio <= :hoy AND g.fechaFin BETWEEN :hoy AND :limite', {
        hoy,
        limite: sumarDias(hoy, f.porVencerEnDias),
      });
    }
    const [items, total] = await qb.skip(f.offset).take(f.limit).getManyAndCount();
    return new Paginado(items.map(aGarantia), total, f.page, f.limit);
  }

  private async buscar(id: number, u: UsuarioActual) {
    const g = await this.base(u).andWhere('g.id = :id', { id }).getOne();
    if (!g) throw Problemas.noEncontrado(`La garantía ${id} no existe.`);
    return g;
  }

  async obtener(id: number, u: UsuarioActual) {
    return aGarantia(await this.buscar(id, u));
  }

  async crear(dto: GarantiaCrearDto) {
    if (!!dto.activoSerie === !!dto.servicioCodigo) {
      throw Problemas.validacion('Indique exactamente uno de activoSerie o servicioCodigo.', [
        { campo: 'activoSerie', mensaje: 'indique activoSerie o servicioCodigo, pero no ambos' },
      ]);
    }
    this.validarFechas(dto.fechaInicio, dto.fechaFin);
    if (dto.activoSerie && !(await this.activos.exists({ where: { serie: dto.activoSerie } }))) {
      throw Problemas.noProcesable(`El equipo ${dto.activoSerie} no existe.`, [
        { campo: 'activoSerie', mensaje: 'no existe' },
      ]);
    }
    if (dto.servicioCodigo && !(await this.servicios.exists({ where: { codigo: dto.servicioCodigo } }))) {
      throw Problemas.noProcesable(`El servicio ${dto.servicioCodigo} no existe.`, [
        { campo: 'servicioCodigo', mensaje: 'no existe' },
      ]);
    }
    const g = await this.repo.save(
      this.repo.create({ ...dto, activoSerie: dto.activoSerie ?? null, servicioCodigo: dto.servicioCodigo ?? null }),
    );
    return aGarantia(g);
  }

  async actualizar(id: number, dto: GarantiaActualizarDto, u: UsuarioActual) {
    if (Object.keys(dto).length === 0) throw Problemas.validacion('Debe enviar al menos un campo para actualizar.');
    const g = await this.buscar(id, u);
    this.validarFechas(dto.fechaInicio ?? g.fechaInicio, dto.fechaFin ?? g.fechaFin);
    Object.assign(g, dto);
    return aGarantia(await this.repo.save(g));
  }

  async eliminar(id: number, u: UsuarioActual) {
    await this.buscar(id, u);
    await this.repo.delete({ id });
  }

  /**
   * RF-11: indica si el equipo o servicio está en garantía a una fecha (por defecto, hoy en Lima).
   * Si hay varias garantías vigentes (p. ej. de venta y de fábrica) se informa la que vence más tarde.
   */
  async consultar(tipo: TipoRecurso, id: string, fecha?: string) {
    const fechaConsulta = fecha ?? hoyLima();
    const garantias = await this.repo.find({
      where: tipo === 'ACTIVO' ? { activoSerie: id } : { servicioCodigo: id },
      order: { fechaFin: 'DESC', id: 'DESC' },
    });
    const vigente = garantias.find((g) => g.fechaInicio <= fechaConsulta && fechaConsulta <= g.fechaFin) ?? null;
    const referencia = vigente ?? garantias[0] ?? null;
    return {
      recurso: { tipo, id },
      fechaConsulta,
      enGarantia: !!vigente,
      fechaInicio: referencia?.fechaInicio ?? null,
      fechaFin: referencia?.fechaFin ?? null,
      diasRestantes: vigente ? diasEntre(fechaConsulta, vigente.fechaFin) : null,
      cobertura: referencia?.cobertura ?? null,
      garantias: garantias.map(aGarantia),
    };
  }

  private validarFechas(inicio: string, fin: string) {
    if (fin <= inicio) {
      throw Problemas.validacion('fechaFin debe ser posterior a fechaInicio.', [
        { campo: 'fechaFin', mensaje: 'debe ser posterior a fechaInicio' },
      ]);
    }
  }
}
