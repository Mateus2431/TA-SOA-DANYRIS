import { applyDecorators } from '@nestjs/common';
import { IsEmail, IsIn, IsISO8601, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { TIPOS_ACTIVO, type TipoActivo } from '../activos/activo.entity';
import { ORIGENES_GARANTIA, type OrigenGarantia } from '../garantias/garantia.entity';
import { ESTADOS_SERVICIO, TIPOS_SERVICIO, type EstadoServicio, type TipoServicio } from '../servicios/servicio.entity';
import { PaginacionDto } from './paginacion.dto';
import { AMayusculas, Recortar, VacioANull } from './validacion';

const RUC = /^\d{11}$/;
const MSG_RUC = { message: 'debe tener 11 dígitos' };
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Fecha sin hora 'AAAA-MM-DD' y válida en el calendario. */
const Fecha = () =>
  applyDecorators(
    Matches(FECHA_RE, { message: 'debe ser una fecha con formato AAAA-MM-DD' }),
    IsISO8601({ strict: true }, { message: 'debe ser una fecha válida' }),
  );

/*
 * DTOs de entrada del servicio. Las mismas clases validan las solicitudes REST y cada fila
 * de las cargas por lotes, de modo que las reglas son idénticas por ambas vías.
 */

// ───────── Clientes ─────────
export class ClienteCrearDto {
  @Recortar() @Matches(RUC, MSG_RUC) ruc: string;
  @Recortar() @IsString() @MinLength(3) @MaxLength(150) razonSocial: string;
  @IsOptional() @Recortar() @IsString() @MaxLength(200) direccion?: string;
  @IsOptional() @Recortar() @IsString() @MaxLength(100) contactoNombre?: string;
  @IsOptional() @Recortar() @IsEmail() @MaxLength(120) contactoEmail?: string;
  @IsOptional() @Recortar() @IsString() @MaxLength(20) contactoTelefono?: string;
}
export class ClienteActualizarDto {
  @IsOptional() @Recortar() @IsString() @MinLength(3) @MaxLength(150) razonSocial?: string;
  @IsOptional() @VacioANull() @IsString() @MaxLength(200) direccion?: string | null;
  @IsOptional() @VacioANull() @IsString() @MaxLength(100) contactoNombre?: string | null;
  @IsOptional() @VacioANull() @IsEmail() @MaxLength(120) contactoEmail?: string | null;
  @IsOptional() @VacioANull() @IsString() @MaxLength(20) contactoTelefono?: string | null;
}

// ───────── Proveedores ─────────
export class ProveedorCrearDto {
  @Recortar() @Matches(RUC, MSG_RUC) ruc: string;
  @Recortar() @IsString() @MinLength(3) @MaxLength(150) razonSocial: string;
  @IsOptional() @Recortar() @IsEmail() @MaxLength(120) contactoEmail?: string;
  @IsOptional() @Recortar() @IsString() @MaxLength(20) telefono?: string;
}
export class ProveedorActualizarDto {
  @IsOptional() @Recortar() @IsString() @MinLength(3) @MaxLength(150) razonSocial?: string;
  @IsOptional() @VacioANull() @IsEmail() @MaxLength(120) contactoEmail?: string | null;
  @IsOptional() @VacioANull() @IsString() @MaxLength(20) telefono?: string | null;
}

// ───────── Activos ─────────
export class ActivoCrearDto {
  @AMayusculas() @IsString() @MinLength(3) @MaxLength(40) serie: string;
  @AMayusculas() @IsIn(TIPOS_ACTIVO) tipo: TipoActivo;
  @Recortar() @IsString() @MinLength(2) @MaxLength(60) marca: string;
  @Recortar() @IsString() @MinLength(1) @MaxLength(80) modelo: string;
  @Recortar() @Matches(RUC, MSG_RUC) clienteRuc: string;
  @IsOptional() @Recortar() @Matches(RUC, MSG_RUC) proveedorRuc?: string;
  @IsOptional() @Fecha() fechaVenta?: string;
  @IsOptional() @Recortar() @IsString() @MaxLength(30) comprobante?: string;
  @IsOptional() @Recortar() @IsString() @MaxLength(500) observaciones?: string;
}
export class ActivoActualizarDto {
  @IsOptional() @AMayusculas() @IsIn(TIPOS_ACTIVO) tipo?: TipoActivo;
  @IsOptional() @Recortar() @IsString() @MinLength(2) @MaxLength(60) marca?: string;
  @IsOptional() @Recortar() @IsString() @MinLength(1) @MaxLength(80) modelo?: string;
  @IsOptional() @Recortar() @Matches(RUC, MSG_RUC) clienteRuc?: string;
  @IsOptional() @VacioANull() @Matches(RUC, MSG_RUC) proveedorRuc?: string | null;
  @IsOptional() @VacioANull() @Fecha() fechaVenta?: string | null;
  @IsOptional() @VacioANull() @IsString() @MaxLength(30) comprobante?: string | null;
  @IsOptional() @VacioANull() @IsString() @MaxLength(500) observaciones?: string | null;
}
export class FiltroActivosDto extends PaginacionDto {
  @IsOptional() @Matches(RUC, MSG_RUC) clienteRuc?: string;
  @IsOptional() @Matches(RUC, MSG_RUC) proveedorRuc?: string;
  @IsOptional() @AMayusculas() @IsIn(TIPOS_ACTIVO) tipo?: TipoActivo;
  @IsOptional() @Recortar() @IsString() @MaxLength(60) marca?: string;
  @IsOptional() @Recortar() @IsString() @MaxLength(100) q?: string;
}

// ───────── Servicios contratados ─────────
export class ServicioCrearDto {
  @AMayusculas() @IsString() @MinLength(3) @MaxLength(20) codigo: string;
  @Recortar() @IsString() @MinLength(3) @MaxLength(120) nombre: string;
  @AMayusculas() @IsIn(TIPOS_SERVICIO) tipo: TipoServicio;
  @Recortar() @Matches(RUC, MSG_RUC) clienteRuc: string;
  @Fecha() fechaInicio: string;
  @IsOptional() @Fecha() fechaFin?: string;
  @IsOptional() @AMayusculas() @IsIn(ESTADOS_SERVICIO) estado?: EstadoServicio;
  @IsOptional() @Recortar() @IsString() @MaxLength(500) descripcion?: string;
}
export class ServicioActualizarDto {
  @IsOptional() @Recortar() @IsString() @MinLength(3) @MaxLength(120) nombre?: string;
  @IsOptional() @AMayusculas() @IsIn(TIPOS_SERVICIO) tipo?: TipoServicio;
  @IsOptional() @Fecha() fechaInicio?: string;
  @IsOptional() @VacioANull() @Fecha() fechaFin?: string | null;
  @IsOptional() @AMayusculas() @IsIn(ESTADOS_SERVICIO) estado?: EstadoServicio;
  @IsOptional() @VacioANull() @IsString() @MaxLength(500) descripcion?: string | null;
}
export class FiltroServiciosDto extends PaginacionDto {
  @IsOptional() @Matches(RUC, MSG_RUC) clienteRuc?: string;
  @IsOptional() @AMayusculas() @IsIn(TIPOS_SERVICIO) tipo?: TipoServicio;
  @IsOptional() @AMayusculas() @IsIn(ESTADOS_SERVICIO) estado?: EstadoServicio;
  @IsOptional() @Recortar() @IsString() @MaxLength(100) q?: string;
}

// ───────── Garantías ─────────
export class GarantiaCrearDto {
  @IsOptional() @AMayusculas() @IsString() @MinLength(3) @MaxLength(40) activoSerie?: string;
  @IsOptional() @AMayusculas() @IsString() @MinLength(3) @MaxLength(20) servicioCodigo?: string;
  @AMayusculas() @IsIn(ORIGENES_GARANTIA) origen: OrigenGarantia;
  @Fecha() fechaInicio: string;
  @Fecha() fechaFin: string;
  @IsOptional() @Recortar() @IsString() @MaxLength(300) cobertura?: string;
}
export class GarantiaActualizarDto {
  @IsOptional() @AMayusculas() @IsIn(ORIGENES_GARANTIA) origen?: OrigenGarantia;
  @IsOptional() @Fecha() fechaInicio?: string;
  @IsOptional() @Fecha() fechaFin?: string;
  @IsOptional() @VacioANull() @IsString() @MaxLength(300) cobertura?: string | null;
}

// ───────── Comunes ─────────
export class FiltroTextoDto extends PaginacionDto {
  @IsOptional() @Recortar() @IsString() @MaxLength(100) q?: string;
}
export class FechaConsultaDto {
  @IsOptional() @Fecha() fecha?: string;
}
