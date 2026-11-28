import { Injectable, PipeTransform, ValidationError, ValidationPipe } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ErrorCampo, Problemas } from './problema';

/** Traduce los mensajes de class-validator al español a partir de la restricción incumplida. */
function traducir(restriccion: string, mensaje: string, campo: string): string {
  const numero = mensaje.match(/(-?\d+(\.\d+)?)/)?.[1];
  const valores = mensaje.split('following values:')[1]?.trim();
  if (/^debe /.test(mensaje)) return `${campo} ${mensaje}`; // mensaje personalizado en español
  switch (restriccion) {
    case 'whitelistValidation':
      return `${campo} no está permitido en esta operación`;
    case 'isNotEmpty':
    case 'isDefined':
      return `${campo} es obligatorio`;
    case 'isString':
      return `${campo} debe ser texto`;
    case 'isEmail':
      return `${campo} debe ser un correo electrónico válido`;
    case 'isInt':
      return `${campo} debe ser un número entero`;
    case 'isNumber':
      return `${campo} debe ser un número`;
    case 'isBoolean':
      return `${campo} debe ser verdadero o falso`;
    case 'isIn':
    case 'isEnum':
      return `${campo} debe ser uno de: ${valores ?? ''}`.trim();
    case 'min':
      return `${campo} debe ser mayor o igual a ${numero}`;
    case 'max':
      return `${campo} debe ser menor o igual a ${numero}`;
    case 'minLength':
      return `${campo} debe tener al menos ${numero} caracteres`;
    case 'maxLength':
      return `${campo} debe tener como máximo ${numero} caracteres`;
    case 'isLength':
      return `${campo} no tiene la longitud requerida`;
    case 'matches':
      return `${campo} no tiene el formato esperado`;
    case 'isDateString':
    case 'isIso8601':
    case 'isISO8601':
      return `${campo} debe ser una fecha válida (AAAA-MM-DD)`;
    case 'minProperties':
      return 'Debe enviar al menos un campo para actualizar';
    default:
      return mensaje;
  }
}

export function aplanar(errores: ValidationError[], prefijo = ''): ErrorCampo[] {
  const salida: ErrorCampo[] = [];
  for (const e of errores) {
    const campo = prefijo ? `${prefijo}.${e.property}` : e.property;
    const restricciones = Object.keys(e.constraints ?? {});
    // Campo ausente: un solo mensaje claro en lugar de todas las reglas incumplidas.
    if (
      (e.value === undefined || e.value === null) &&
      restricciones.length &&
      !restricciones.includes('whitelistValidation')
    ) {
      salida.push({ campo, mensaje: `${campo} es obligatorio` });
      continue;
    }
    // Un mensaje por campo (el primero incumplido) para que el error sea fácil de leer.
    const [primera] = Object.entries(e.constraints ?? {});
    if (primera) salida.push({ campo, mensaje: traducir(primera[0], primera[1], campo) });
    if (e.children?.length) salida.push(...aplanar(e.children, campo));
  }
  return salida;
}

/** Pipe global de validación: rechaza campos desconocidos y responde 400 con errores por campo. */
export const crearPipeValidacion = () =>
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
    exceptionFactory: (errores) => {
      const lista = aplanar(errores);
      return Problemas.validacion(
        `La solicitud contiene ${lista.length} error${lista.length === 1 ? '' : 'es'} de validación.`,
        lista,
      );
    },
  });

/** Convierte 'true'/'false' (query string o multipart) en booleano real. */
export const ABooleano = () =>
  Transform(({ obj, key }) => {
    const v = obj[key];
    if (v === true || v === 'true' || v === '1') return true;
    if (v === false || v === 'false' || v === '0') return false;
    return v;
  });

/** Recorta espacios en blanco de un texto. */
export const Recortar = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** Normaliza a mayúsculas (series, códigos, categorías). */
export const AMayusculas = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));

/** Convierte cadena vacía en null (para desvincular). */
export const VacioANull = () => Transform(({ value }) => (value === '' ? null : value));

/** Pipe para identificadores numéricos de ruta: 400 con mensaje claro si no es un entero positivo. */
@Injectable()
export class IdPipe implements PipeTransform<string, number> {
  transform(valor: string, meta: { data?: string }) {
    const n = Number(valor);
    if (!/^\d+$/.test(String(valor)) || !Number.isSafeInteger(n) || n < 1) {
      throw Problemas.validacion(`El identificador "${meta.data ?? 'id'}" debe ser un entero positivo.`, [
        { campo: meta.data ?? 'id', mensaje: 'debe ser un entero positivo' },
      ]);
    }
    return n;
  }
}

/** Valida que un parámetro de ruta sea RUC (11 dígitos). */
@Injectable()
export class RucPipe implements PipeTransform<string, string> {
  transform(valor: string, meta: { data?: string }) {
    if (!/^\d{11}$/.test(valor)) {
      throw Problemas.validacion('El RUC debe tener 11 dígitos.', [
        { campo: meta.data ?? 'ruc', mensaje: 'debe tener 11 dígitos' },
      ]);
    }
    return valor;
  }
}

/** Normaliza un identificador de ruta (serie o código) a mayúsculas y valida su longitud. */
@Injectable()
export class CodigoPipe implements PipeTransform<string, string> {
  transform(valor: string, meta: { data?: string }) {
    const v = decodeURIComponent(valor).trim().toUpperCase();
    if (v.length < 3 || v.length > 40) {
      throw Problemas.validacion(`"${meta.data}" debe tener entre 3 y 40 caracteres.`, [
        { campo: meta.data ?? 'id', mensaje: 'debe tener entre 3 y 40 caracteres' },
      ]);
    }
    return v;
  }
}

/** Valida un UUID de ruta. */
@Injectable()
export class UuidPipe implements PipeTransform<string, string> {
  transform(valor: string, meta: { data?: string }) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor)) {
      throw Problemas.validacion(`"${meta.data}" debe ser un UUID.`, [
        { campo: meta.data ?? 'id', mensaje: 'debe ser un UUID' },
      ]);
    }
    return valor.toLowerCase();
  }
}
