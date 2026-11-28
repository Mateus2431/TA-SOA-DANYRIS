import { createHash } from 'crypto';
import { readFileSync } from 'fs';

export interface Huellas {
  sha256: string;
  sha512: string;
  bytes: number;
}

/** SHA-256 y SHA-512 (hex) de un contenido. */
export function huellasDe(contenido: Buffer): Huellas {
  return {
    sha256: createHash('sha256').update(contenido).digest('hex'),
    sha512: createHash('sha512').update(contenido).digest('hex'),
    bytes: contenido.length,
  };
}

export const huellasDeArchivo = (ruta: string) => huellasDe(readFileSync(ruta));
