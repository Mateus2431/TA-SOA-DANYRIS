import { parse } from 'csv-parse/sync';
import * as ExcelJS from 'exceljs';

export type Fila = Record<string, unknown>;

/** Lee un CSV (separado por coma o punto y coma, con o sin BOM) y devuelve las filas como objetos. */
export function leerCsv(buffer: Buffer): { encabezados: string[]; filas: Fila[] } {
  const texto = buffer.toString('utf8').replace(/^﻿/, '');
  const primera = texto.split(/\r?\n/, 1)[0] ?? '';
  const delimitador = (primera.match(/;/g)?.length ?? 0) > (primera.match(/,/g)?.length ?? 0) ? ';' : ',';
  const registros: string[][] = parse(texto, {
    delimiter: delimitador,
    skip_empty_lines: true,
    relax_column_count: true,
    trim: true,
  });
  const [encabezados = [], ...resto] = registros;
  const claves = encabezados.map(normalizarEncabezado);
  return {
    encabezados: claves,
    filas: resto.map((r) => Object.fromEntries(claves.map((k, i) => [k, r[i] ?? '']))),
  };
}

/** Lee la primera hoja de un XLSX; la primera fila contiene los encabezados. */
export async function leerXlsx(buffer: Buffer): Promise<{ encabezados: string[]; filas: Fila[] }> {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(buffer as any);
  const hoja = libro.worksheets[0];
  if (!hoja) return { encabezados: [], filas: [] };

  const valor = (c: ExcelJS.Cell): unknown => {
    const v = c.value as any;
    if (v === null || v === undefined) return '';
    if (v instanceof Date) return v;
    if (typeof v === 'object') {
      if ('text' in v) return String(v.text);
      if ('richText' in v) return v.richText.map((t: any) => t.text).join('');
      if ('result' in v) return v.result ?? '';
    }
    return typeof v === 'number' ? String(v) : String(v).trim();
  };

  const encabezados: string[] = [];
  hoja.getRow(1).eachCell({ includeEmpty: false }, (c, col) => {
    encabezados[col - 1] = normalizarEncabezado(String(valor(c)));
  });
  const filas: Fila[] = [];
  for (let n = 2; n <= hoja.rowCount; n++) {
    const fila = hoja.getRow(n);
    const obj: Fila = {};
    let vacia = true;
    encabezados.forEach((k, i) => {
      if (!k) return;
      const v = valor(fila.getCell(i + 1));
      if (v !== '') vacia = false;
      obj[k] = v;
    });
    if (!vacia) filas.push(obj);
  }
  return { encabezados: encabezados.filter(Boolean), filas };
}

/** 'Cliente RUC' / 'clienteruc' / 'clienteRuc' → 'clienteruc' (comparación insensible a mayúsculas y espacios). */
export function normalizarEncabezado(h: string) {
  return h
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toLowerCase();
}
