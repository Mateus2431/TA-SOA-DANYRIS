import writeExcelFile from 'write-excel-file/browser';

/**
 * Exportación a Excel (.xlsx) en el navegador.
 * Reemplaza a la librería "xlsx" 0.18.5 de npm, que tiene vulnerabilidades sin corrección publicada en
 * el registro (GHSA-4r6h-8v6p-xvw6 contaminación de prototipos, GHSA-5pgg-2g8v-p4x9 ReDoS) — apartado 7.10.
 */
type Celda = string | number | boolean | Date | null | undefined;
export interface Hoja {
  nombre: string;
  /** Filas como arreglo de arreglos (la primera es el encabezado) o como lista de objetos. */
  filas: Celda[][] | Record<string, Celda>[];
}

function aMatriz(filas: Hoja['filas']): (Celda | { value: Celda; fontWeight: 'bold' })[][] {
  if (filas.length === 0) return [[null]];
  if (Array.isArray(filas[0])) {
    const [enc, ...resto] = filas as Celda[][];
    return [enc.map((v) => ({ value: v, fontWeight: 'bold' as const })), ...resto];
  }
  const objetos = filas as Record<string, Celda>[];
  const columnas = [...new Set(objetos.flatMap((o) => Object.keys(o)))];
  return [columnas.map((c) => ({ value: c, fontWeight: 'bold' as const })), ...objetos.map((o) => columnas.map((c) => o[c] ?? null))];
}

export async function exportarExcel(archivo: string, hojas: Hoja[]) {
  const libro = hojas.map((h) => ({ data: aMatriz(h.filas) as never, sheet: h.nombre.slice(0, 31), stickyRowsCount: 1 }));
  await writeExcelFile(libro).toFile(archivo);
}
