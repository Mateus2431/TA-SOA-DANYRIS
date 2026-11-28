import { plainToInstance } from 'class-transformer';
import { ActivoCrearDto, ClienteCrearDto, GarantiaCrearDto, ProveedorCrearDto, ServicioCrearDto } from '../common/dtos';
import type { TipoImportacion } from './importacion.entity';

/**
 * Definición de cada tipo de carga: columnas esperadas (en el orden de la plantilla),
 * columnas obligatorias, DTO con el que se valida cada fila y una fila de ejemplo.
 */
export const PLANTILLAS: Record<
  TipoImportacion,
  { columnas: string[]; obligatorias: string[]; dto: new () => object; ejemplo: string[] }
> = {
  clientes: {
    columnas: ['ruc', 'razonSocial', 'direccion', 'contactoNombre', 'contactoEmail', 'contactoTelefono'],
    obligatorias: ['ruc', 'razonSocial'],
    dto: ClienteCrearDto,
    ejemplo: [
      '20512345678',
      'Comercial Andina del Sur S.A.C.',
      'Av. Lima 123, Lurín',
      'María Salazar',
      'admin@andina.test',
      '014301122',
    ],
  },
  proveedores: {
    columnas: ['ruc', 'razonSocial', 'contactoEmail', 'telefono'],
    obligatorias: ['ruc', 'razonSocial'],
    dto: ProveedorCrearDto,
    ejemplo: ['20100123456', 'Distribuidora Tech Perú S.A.C.', 'ventas@techperu.test', '014445566'],
  },
  activos: {
    columnas: [
      'serie',
      'tipo',
      'marca',
      'modelo',
      'clienteRuc',
      'proveedorRuc',
      'fechaVenta',
      'comprobante',
      'observaciones',
    ],
    obligatorias: ['serie', 'tipo', 'marca', 'modelo', 'clienteRuc'],
    dto: ActivoCrearDto,
    ejemplo: [
      'HP-M404-7X2K91',
      'IMPRESORA',
      'HP',
      'LaserJet Pro M404dn',
      '20512345678',
      '20100123456',
      '2025-11-20',
      'F001-000123',
      'Área de caja',
    ],
  },
  servicios: {
    columnas: ['codigo', 'nombre', 'tipo', 'clienteRuc', 'fechaInicio', 'fechaFin', 'estado', 'descripcion'],
    obligatorias: ['codigo', 'nombre', 'tipo', 'clienteRuc', 'fechaInicio'],
    dto: ServicioCrearDto,
    ejemplo: [
      'SRV-2026-010',
      'Soporte técnico mensual',
      'SOPORTE_TECNICO',
      '20512345678',
      '2026-01-01',
      '',
      'ACTIVO',
      'Visitas quincenales',
    ],
  },
  garantias: {
    columnas: ['activoSerie', 'servicioCodigo', 'origen', 'fechaInicio', 'fechaFin', 'cobertura'],
    obligatorias: ['origen', 'fechaInicio', 'fechaFin'],
    dto: GarantiaCrearDto,
    ejemplo: ['HP-M404-7X2K91', '', 'VENTA', '2025-11-20', '2026-11-20', 'Partes y mano de obra'],
  },
};

export function plantillaCsv(tipo: TipoImportacion) {
  const p = PLANTILLAS[tipo];
  const esc = (v: string) => (/[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return `﻿${p.columnas.join(',')}\n${p.ejemplo.map(esc).join(',')}\n`;
}

/** Convierte una fila (claves normalizadas) en la instancia del DTO del tipo. */
export function filaADto(tipo: TipoImportacion, fila: Record<string, unknown>) {
  const p = PLANTILLAS[tipo];
  const plano: Record<string, unknown> = {};
  for (const col of p.columnas) {
    const v = fila[col.toLowerCase()];
    if (v !== undefined && v !== null && v !== '') plano[col] = v;
  }
  return plainToInstance(p.dto, plano);
}
