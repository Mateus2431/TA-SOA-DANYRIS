import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { validate } from 'class-validator';
import { In, Repository } from 'typeorm';
import { Activo } from '../activos/activo.entity';
import { Cliente } from '../clientes/cliente.entity';
import { normalizarFecha } from '../common/fechas';
import { Problemas } from '../common/problema';
import { aplanar } from '../common/validacion';
import { Proveedor } from '../proveedores/proveedor.entity';
import { Servicio } from '../servicios/servicio.entity';
import type { TipoImportacion } from './importacion.entity';
import { Fila, leerCsv, leerXlsx } from './lectores';
import { filaADto, PLANTILLAS } from './plantillas';

/** Umbral del riesgo R04: más del 10 % de filas rechazadas indica una fuente no apta. */
const UMBRAL_RECHAZO = 0.1;
const MAX_HALLAZGOS = 300;

type TipoHallazgo =
  | 'columna-faltante'
  | 'columna-desconocida'
  | 'fila-invalida'
  | 'clave-duplicada'
  | 'referencia-inexistente'
  | 'fecha-ambigua'
  | 'formato-fecha-mixto'
  | 'ruc-digito-verificador'
  | 'variante-de-escritura';

export interface Hallazgo {
  tipo: TipoHallazgo;
  severidad: 'error' | 'advertencia';
  fila: number | null;
  campo: string | null;
  valor: string | null;
  mensaje: string;
}

/** Clave natural de cada tipo de registro (identificador común entre fuentes). */
const CLAVE: Record<TipoImportacion, string | null> = {
  clientes: 'ruc',
  proveedores: 'ruc',
  activos: 'serie',
  servicios: 'codigo',
  garantias: null,
};

/** RUC peruano: 11 dígitos y dígito verificador módulo 11 (SUNAT). */
export function rucValido(ruc: string) {
  if (!/^\d{11}$/.test(ruc)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((acc, p, i) => acc + p * Number(ruc[i]), 0);
  const dv = (11 - (suma % 11)) % 10;
  return dv === Number(ruc[10]);
}

const formatoFecha = (v: unknown) => {
  if (v instanceof Date) return 'excel';
  const s = String(v ?? '').trim();
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(s)) return 'AAAA-MM-DD';
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) return 'DD/MM/AAAA';
  return s ? 'no-reconocido' : null;
};

/** Normaliza un nombre de modelo para detectar variantes: "LaserJet Pro M404-dn" ≈ "laserjet pro m404dn". */
const huellaModelo = (m: string) =>
  m
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');

/**
 * Perfilado de una fuente antes de importarla (riesgo R04 y riesgos de incompatibilidad entre fuentes).
 * Analiza el archivo con las mismas reglas que la importación, pero NO guarda nada:
 * columnas faltantes o desconocidas, filas inválidas, claves duplicadas dentro del archivo,
 * referencias a clientes/proveedores/equipos inexistentes, formatos de fecha mezclados o ambiguos,
 * RUC con dígito verificador incorrecto y variantes de escritura del mismo modelo.
 */
@Injectable()
export class PerfiladoService {
  constructor(
    @InjectRepository(Cliente) private readonly clientes: Repository<Cliente>,
    @InjectRepository(Proveedor) private readonly proveedores: Repository<Proveedor>,
    @InjectRepository(Activo) private readonly activos: Repository<Activo>,
    @InjectRepository(Servicio) private readonly servicios: Repository<Servicio>,
  ) {}

  async perfilar(tipo: TipoImportacion, archivo: Express.Multer.File) {
    let datos: { encabezados: string[]; filas: Fila[] };
    try {
      datos = archivo.originalname.toLowerCase().endsWith('.xlsx')
        ? await leerXlsx(archivo.buffer)
        : leerCsv(archivo.buffer);
    } catch {
      throw Problemas.noProcesable('No se pudo leer el archivo. Verifique que sea un CSV o XLSX válido.', [
        { campo: 'archivo', mensaje: 'no es un CSV o XLSX legible' },
      ]);
    }
    const plantilla = PLANTILLAS[tipo];
    const hallazgos: Hallazgo[] = [];
    const agregar = (h: Hallazgo) => hallazgos.length < MAX_HALLAZGOS && hallazgos.push(h);
    const esperadas = plantilla.columnas.map((c) => c.toLowerCase());

    for (const c of plantilla.obligatorias.filter((c) => !datos.encabezados.includes(c.toLowerCase()))) {
      agregar({
        tipo: 'columna-faltante',
        severidad: 'error',
        fila: 1,
        campo: c,
        valor: null,
        mensaje: `Falta la columna obligatoria "${c}".`,
      });
    }
    for (const c of datos.encabezados.filter((c) => c && !esperadas.includes(c))) {
      agregar({
        tipo: 'columna-desconocida',
        severidad: 'advertencia',
        fila: 1,
        campo: c,
        valor: null,
        mensaje: `La columna "${c}" no pertenece a la plantilla y se ignorará.`,
      });
    }

    const clave = CLAVE[tipo];
    const vistas = new Map<string, number>();
    const formatos = new Map<string, number>();
    const modelos = new Map<string, Set<string>>();
    const refs = {
      clienteRuc: new Set<string>(),
      proveedorRuc: new Set<string>(),
      activoSerie: new Set<string>(),
      servicioCodigo: new Set<string>(),
    };
    const filasDeRef = new Map<string, number[]>();
    const filasInvalidas = new Set<number>();
    const enArchivo = new Set<string>();

    for (const [i, cruda] of datos.filas.entries()) {
      const fila = i + 2;
      let filaConError = false;
      // Fechas: formato usado y fechas ambiguas (día y mes ≤ 12 en DD/MM/AAAA)
      for (const [k, v] of Object.entries(cruda)) {
        if (!k.startsWith('fecha') || v === '' || v === null || v === undefined) continue;
        const f = formatoFecha(v);
        if (f) formatos.set(f, (formatos.get(f) ?? 0) + 1);
        const m = /^(\d{1,2})\/(\d{1,2})\/\d{4}$/.exec(String(v).trim());
        if (m && Number(m[1]) <= 12 && Number(m[2]) <= 12 && m[1] !== m[2]) {
          agregar({
            tipo: 'fecha-ambigua',
            severidad: 'advertencia',
            fila,
            campo: k,
            valor: String(v),
            mensaje: `"${v}" se interpretará como día/mes/año (${normalizarFecha(v)}); confirme que la fuente no usa mes/día.`,
          });
        }
      }
      // RUC con dígito verificador incorrecto (el formato de 11 dígitos lo valida el DTO)
      for (const [k, v] of Object.entries(cruda)) {
        if (!k.includes('ruc') || !v) continue;
        const ruc = String(v).replace(/\D/g, '');
        if (/^\d{11}$/.test(ruc) && !rucValido(ruc)) {
          agregar({
            tipo: 'ruc-digito-verificador',
            severidad: 'advertencia',
            fila,
            campo: k,
            valor: ruc,
            mensaje: `El RUC ${ruc} no cumple el dígito verificador de SUNAT; puede estar mal digitado.`,
          });
        }
      }
      const normal: Fila = {};
      for (const [k, v] of Object.entries(cruda)) {
        normal[k] =
          k.includes('ruc') && v ? String(v).replace(/\D/g, '') : k.startsWith('fecha') ? (normalizarFecha(v) ?? v) : v;
      }
      const dto: any = filaADto(tipo, normal);
      const fallas = aplanar(await validate(dto, { whitelist: true, forbidNonWhitelisted: false }));
      for (const f of fallas) {
        filaConError = true;
        agregar({
          tipo: 'fila-invalida',
          severidad: 'error',
          fila,
          campo: f.campo,
          valor: dto[f.campo] != null ? String(dto[f.campo]) : null,
          mensaje: f.mensaje,
        });
      }
      if (clave && dto[clave]) {
        const k = String(dto[clave]);
        if (vistas.has(k)) {
          filaConError = true;
          agregar({
            tipo: 'clave-duplicada',
            severidad: 'error',
            fila,
            campo: clave,
            valor: k,
            mensaje: `${clave} ${k} ya aparece en la fila ${vistas.get(k)} del mismo archivo.`,
          });
        } else vistas.set(k, fila);
        enArchivo.add(k);
      }
      for (const campo of Object.keys(refs) as (keyof typeof refs)[]) {
        if (dto[campo]) {
          refs[campo].add(dto[campo]);
          const k = `${campo}:${dto[campo]}`;
          filasDeRef.set(k, [...(filasDeRef.get(k) ?? []), fila]);
        }
      }
      if (tipo === 'activos' && dto.modelo && dto.marca) {
        const h = `${huellaModelo(dto.marca)}|${huellaModelo(dto.modelo)}`;
        modelos.set(h, (modelos.get(h) ?? new Set()).add(`${dto.marca} ${dto.modelo}`));
      }
      if (filaConError) filasInvalidas.add(fila);
    }

    // Referencias a registros que no existen ni en la base ni en el mismo archivo
    const existentes = async (repo: Repository<any>, col: string, valores: Set<string>) =>
      valores.size
        ? new Set(
            (await repo.find({ where: { [col]: In([...valores]) }, select: [col] as any })).map((r: any) => r[col]),
          )
        : new Set<string>();
    const fuentes: [keyof typeof refs, Repository<any>, string][] = [
      ['clienteRuc', this.clientes, 'ruc'],
      ['proveedorRuc', this.proveedores, 'ruc'],
      ['activoSerie', this.activos, 'serie'],
      ['servicioCodigo', this.servicios, 'codigo'],
    ];
    for (const [campo, repo, col] of fuentes) {
      const hay = await existentes(repo, col, refs[campo]);
      for (const v of refs[campo]) {
        const propio = (tipo === 'clientes' || tipo === 'proveedores') && campo.endsWith('Ruc') && enArchivo.has(v);
        if (!hay.has(v) && !propio) {
          const filas = filasDeRef.get(`${campo}:${v}`) ?? [];
          for (const f of filas) filasInvalidas.add(f);
          agregar({
            tipo: 'referencia-inexistente',
            severidad: 'error',
            fila: filas[0] ?? null,
            campo,
            valor: v,
            mensaje: `${campo} ${v} no existe en el Servicio de Clientes y Activos (fila${filas.length > 1 ? 's' : ''} ${filas.join(', ')}); cárguelo antes o corrija el valor.`,
          });
        }
      }
    }

    if (formatos.size > 1) {
      const detalle = [...formatos.entries()].map(([f, n]) => `${f}: ${n}`).join(', ');
      agregar({
        tipo: 'formato-fecha-mixto',
        severidad: 'advertencia',
        fila: null,
        campo: null,
        valor: null,
        mensaje: `La fuente mezcla formatos de fecha (${detalle}).`,
      });
    }
    for (const variantes of modelos.values()) {
      if (variantes.size > 1) {
        agregar({
          tipo: 'variante-de-escritura',
          severidad: 'advertencia',
          fila: null,
          campo: 'modelo',
          valor: [...variantes].join(' | '),
          mensaje: `El mismo modelo está escrito de ${variantes.size} formas; normalícelo para que las consultas lo agrupen.`,
        });
      }
    }

    // Registros que ya existen: la importación los actualizaría en lugar de insertarlos
    let yaExisten = 0;
    if (clave) {
      const repo =
        tipo === 'clientes'
          ? this.clientes
          : tipo === 'proveedores'
            ? this.proveedores
            : tipo === 'activos'
              ? this.activos
              : this.servicios;
      yaExisten = (await existentes(repo, clave, enArchivo)).size;
    }

    const totalFilas = datos.filas.length;
    const invalidas = filasInvalidas.size;
    const columnasFaltantes = hallazgos.some((h) => h.tipo === 'columna-faltante');
    const porcentaje = totalFilas ? invalidas / totalFilas : 0;
    const errores = hallazgos.filter((h) => h.severidad === 'error').length;
    const veredicto =
      columnasFaltantes || porcentaje > UMBRAL_RECHAZO
        ? 'no-apto'
        : errores || hallazgos.length
          ? 'apto-con-observaciones'
          : 'apto';

    return {
      tipo,
      archivoNombre: archivo.originalname.slice(0, 200),
      totalFilas,
      filasValidas: totalFilas - invalidas,
      filasInvalidas: invalidas,
      porcentajeRechazo: Math.round(porcentaje * 1000) / 10,
      umbralRechazo: UMBRAL_RECHAZO * 100,
      seInsertarian: Math.max(0, clave ? enArchivo.size - yaExisten : totalFilas - invalidas),
      seActualizarian: yaExisten,
      formatosFecha: Object.fromEntries(formatos),
      veredicto,
      hallazgos,
    };
  }
}
