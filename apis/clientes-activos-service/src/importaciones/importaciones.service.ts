import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { validate } from 'class-validator';
import { Repository } from 'typeorm';
import type { UsuarioActual } from '../auth/usuario-actual';
import { ActivosService } from '../activos/activos.service';
import { Activo } from '../activos/activo.entity';
import { ClientesService } from '../clientes/clientes.service';
import { Cliente } from '../clientes/cliente.entity';
import type { Configuracion } from '../config/configuracion';
import { normalizarFecha } from '../common/fechas';
import { PaginacionDto } from '../common/paginacion.dto';
import { aImportacion } from '../common/presentacion';
import { ProblemaException, Problemas } from '../common/problema';
import { Paginado } from '../common/respuesta';
import { aplanar } from '../common/validacion';
import { Garantia } from '../garantias/garantia.entity';
import { GarantiasService } from '../garantias/garantias.service';
import { Proveedor } from '../proveedores/proveedor.entity';
import { ProveedoresService } from '../proveedores/proveedores.service';
import { Servicio } from '../servicios/servicio.entity';
import { ServiciosService } from '../servicios/servicios.service';
import { EstadoImportacion, ErrorImportacion, Importacion, TipoImportacion } from './importacion.entity';
import { Fila, leerCsv, leerXlsx } from './lectores';
import { filaADto, PLANTILLAS } from './plantillas';

const MAX_ERRORES = 500;
/** Contexto con el que se aplican las reglas de negocio durante la carga (administrador de la plataforma). */
const SISTEMA: UsuarioActual = {
  id: 0,
  username: 'importacion',
  email: 'sistema',
  role: 'super-admi',
  empresaId: null,
  empresaRuc: null,
  token: '',
};

/**
 * Carga por lotes (RF-10, NI-01, NI-07):
 * - se acepta el archivo de inmediato (202) y se procesa en segundo plano;
 * - cada fila se valida con las mismas reglas que la API REST (DTO + servicios de dominio);
 * - es idempotente: si el registro ya existe se actualiza (upsert por RUC, serie o código);
 * - las filas inválidas se rechazan con su número de fila y el motivo, sin detener la carga.
 */
@Injectable()
export class ImportacionesService {
  private readonly logger = new Logger('Importaciones');
  private readonly maxFilas: number;

  constructor(
    @InjectRepository(Importacion) private readonly repo: Repository<Importacion>,
    @InjectRepository(Cliente) private readonly clientesRepo: Repository<Cliente>,
    @InjectRepository(Proveedor) private readonly proveedoresRepo: Repository<Proveedor>,
    @InjectRepository(Activo) private readonly activosRepo: Repository<Activo>,
    @InjectRepository(Servicio) private readonly serviciosRepo: Repository<Servicio>,
    @InjectRepository(Garantia) private readonly garantiasRepo: Repository<Garantia>,
    private readonly clientes: ClientesService,
    private readonly proveedores: ProveedoresService,
    private readonly activos: ActivosService,
    private readonly servicios: ServiciosService,
    private readonly garantias: GarantiasService,
    config: ConfigService,
  ) {
    this.maxFilas = config.get<Configuracion>('app')!.importaciones.maxFilas;
  }

  async listar(p: PaginacionDto, tipo?: TipoImportacion, estado?: EstadoImportacion) {
    const [items, total] = await this.repo.findAndCount({
      where: { ...(tipo ? { tipo } : {}), ...(estado ? { estado } : {}) },
      order: { createdAt: 'DESC' },
      skip: p.offset,
      take: p.limit,
    });
    return new Paginado(items.map(aImportacion), total, p.page, p.limit);
  }

  async obtener(id: string) {
    const i = await this.repo.findOne({ where: { id } });
    if (!i) throw Problemas.noEncontrado(`La importación ${id} no existe.`);
    return aImportacion(i);
  }

  /** Registra la importación y programa su procesamiento; responde de inmediato. */
  async aceptar(tipo: TipoImportacion, archivo: Express.Multer.File, u: UsuarioActual) {
    const imp = await this.repo.save(
      this.repo.create({
        tipo,
        archivoNombre: archivo.originalname.slice(0, 200),
        estado: 'PENDIENTE',
        creadoPor: u.email,
      }),
    );
    const buffer = archivo.buffer;
    const esXlsx = archivo.originalname.toLowerCase().endsWith('.xlsx');
    setImmediate(() => {
      this.procesar(imp.id, tipo, buffer, esXlsx).catch((e) =>
        this.logger.error(`Importación ${imp.id} falló: ${(e as Error).message}`),
      );
    });
    return aImportacion(imp);
  }

  async procesar(id: string, tipo: TipoImportacion, buffer: Buffer, esXlsx: boolean) {
    await this.repo.update({ id }, { estado: 'PROCESANDO' });
    const errores: ErrorImportacion[] = [];
    const fallar = (mensaje: string) =>
      this.repo.update(
        { id },
        { estado: 'FALLIDA', errores: [{ fila: 1, campo: null, mensaje }], finishedAt: new Date() },
      );

    let datos: { encabezados: string[]; filas: Fila[] };
    try {
      datos = esXlsx ? await leerXlsx(buffer) : leerCsv(buffer);
    } catch {
      return fallar('No se pudo leer el archivo. Verifique que sea un CSV o XLSX válido.');
    }
    const plantilla = PLANTILLAS[tipo];
    const faltantes = plantilla.obligatorias.filter((c) => !datos.encabezados.includes(c.toLowerCase()));
    if (faltantes.length) return fallar(`Faltan columnas obligatorias: ${faltantes.join(', ')}.`);
    if (datos.filas.length > this.maxFilas) return fallar(`El archivo supera el máximo de ${this.maxFilas} filas.`);

    let insertadas = 0;
    let actualizadas = 0;
    let rechazadas = 0;
    for (const [i, filaCruda] of datos.filas.entries()) {
      const numero = i + 2; // la fila 1 son los encabezados
      try {
        const dto = filaADto(tipo, this.normalizar(filaCruda));
        const fallas = await validate(dto, { whitelist: true, forbidNonWhitelisted: false });
        if (fallas.length) {
          rechazadas++;
          for (const f of aplanar(fallas)) errores.push({ fila: numero, campo: f.campo, mensaje: f.mensaje });
          continue;
        }
        (await this.guardar(tipo, dto as any)) === 'insertada' ? insertadas++ : actualizadas++;
      } catch (e) {
        rechazadas++;
        const p = e instanceof ProblemaException ? e : null;
        errores.push({
          fila: numero,
          campo: p?.errores?.[0]?.campo ?? null,
          mensaje: p?.detalle ?? 'Error inesperado al procesar la fila.',
        });
        if (!p) this.logger.warn(`Fila ${numero} de ${id}: ${(e as Error).message}`);
      }
    }

    await this.repo.update(
      { id },
      {
        estado: 'COMPLETADA',
        totalFilas: datos.filas.length,
        insertadas,
        actualizadas,
        rechazadas,
        errores: errores.slice(0, MAX_ERRORES),
        finishedAt: new Date(),
      },
    );
    this.logger.log(
      `Importación ${id} (${tipo}): ${insertadas} insertadas, ${actualizadas} actualizadas, ${rechazadas} rechazadas.`,
    );
  }

  /** Limpieza previa: RUC solo dígitos y fechas a AAAA-MM-DD (acepta DD/MM/AAAA y fechas de Excel). */
  private normalizar(fila: Fila): Fila {
    const salida: Fila = {};
    for (const [k, v] of Object.entries(fila)) {
      if (k.includes('ruc') && v !== '' && v !== null && v !== undefined) {
        salida[k] = String(v).replace(/\D/g, '');
      } else if (k.startsWith('fecha')) {
        salida[k] = normalizarFecha(v) ?? (v instanceof Date ? '' : v);
      } else {
        salida[k] = v instanceof Date ? v.toISOString().slice(0, 10) : v;
      }
    }
    return salida;
  }

  /** Inserta o actualiza reutilizando las reglas de los servicios de dominio. */
  private async guardar(tipo: TipoImportacion, d: any): Promise<'insertada' | 'actualizada'> {
    const sinClave = (obj: any, clave: string) => {
      const { [clave]: _omitido, ...resto } = obj;
      return resto;
    };
    switch (tipo) {
      case 'clientes':
        if (await this.clientesRepo.exists({ where: { ruc: d.ruc } })) {
          await this.clientes.actualizar(d.ruc, sinClave(d, 'ruc'), SISTEMA);
          return 'actualizada';
        }
        await this.clientes.crear(d);
        return 'insertada';
      case 'proveedores':
        if (await this.proveedoresRepo.exists({ where: { ruc: d.ruc } })) {
          await this.proveedores.actualizar(d.ruc, sinClave(d, 'ruc'), SISTEMA);
          return 'actualizada';
        }
        await this.proveedores.crear(d);
        return 'insertada';
      case 'activos':
        if (await this.activosRepo.exists({ where: { serie: d.serie } })) {
          await this.activos.actualizar(d.serie, sinClave(d, 'serie'), SISTEMA);
          return 'actualizada';
        }
        await this.activos.crear(d);
        return 'insertada';
      case 'servicios':
        if (await this.serviciosRepo.exists({ where: { codigo: d.codigo } })) {
          await this.servicios.actualizar(d.codigo, sinClave(sinClave(d, 'codigo'), 'clienteRuc'), SISTEMA);
          return 'actualizada';
        }
        await this.servicios.crear(d);
        return 'insertada';
      case 'garantias': {
        const existente = await this.garantiasRepo.findOne({
          where: {
            ...(d.activoSerie ? { activoSerie: d.activoSerie } : { servicioCodigo: d.servicioCodigo }),
            origen: d.origen,
            fechaInicio: d.fechaInicio,
          },
        });
        if (existente) {
          await this.garantias.actualizar(
            existente.id,
            { fechaFin: d.fechaFin, cobertura: d.cobertura ?? null },
            SISTEMA,
          );
          return 'actualizada';
        }
        await this.garantias.crear(d);
        return 'insertada';
      }
    }
  }
}
