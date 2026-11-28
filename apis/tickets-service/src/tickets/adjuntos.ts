import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { randomUUID } from 'crypto';
import { closeSync, mkdirSync, openSync, readSync, rmSync } from 'fs';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { ProblemaException } from '../common/problema';

export const EXTENSIONES_PERMITIDAS = ['.jpg', '.jpeg', '.png', '.pdf', '.docx', '.xlsx'];

/**
 * Configuración de carga de adjuntos: máx. 3 archivos de 5 MB (jpg, png, pdf, docx, xlsx).
 * Los archivos se guardan con un nombre aleatorio (UUID) para que no sean adivinables;
 * solo se descargan a través de la API, que verifica el acceso al ticket.
 */
export function opcionesAdjuntos(directorio: string, maxBytes: number): MulterOptions {
  mkdirSync(directorio, { recursive: true });
  return {
    storage: diskStorage({
      destination: directorio,
      filename: (_req, file, cb) => cb(null, `${randomUUID()}${extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: maxBytes, files: 3 },
    fileFilter: (_req, file, cb) => {
      const ext = extname(file.originalname).toLowerCase();
      if (!EXTENSIONES_PERMITIDAS.includes(ext)) {
        return cb(
          new ProblemaException(
            'tipo-no-soportado',
            `El archivo "${file.originalname}" no es de un tipo permitido (${EXTENSIONES_PERMITIDAS.join(', ')}).`,
          ),
          false,
        );
      }
      cb(null, true);
    },
  };
}

/** Firma (primeros bytes) que debe tener cada tipo de archivo permitido. */
const FIRMAS: Record<string, number[][]> = {
  '.pdf': [[0x25, 0x50, 0x44, 0x46]], // %PDF
  '.png': [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  '.jpg': [[0xff, 0xd8, 0xff]],
  '.jpeg': [[0xff, 0xd8, 0xff]],
  '.docx': [[0x50, 0x4b, 0x03, 0x04]], // contenedor ZIP de Office Open XML
  '.xlsx': [[0x50, 0x4b, 0x03, 0x04]],
};

/**
 * Verifica que el contenido real de cada archivo coincida con su extensión (RS-08): un ejecutable
 * renombrado a .pdf se rechaza. Si alguno no coincide, se eliminan todos los archivos de la solicitud
 * y se responde 415.
 */
export function verificarContenido(archivos: Express.Multer.File[] | undefined) {
  const lista = archivos ?? [];
  const invalido = lista.find((a) => {
    const firmas = FIRMAS[extname(a.filename).toLowerCase()];
    if (!firmas) return true;
    const cabecera = Buffer.alloc(8);
    const fd = openSync(a.path, 'r');
    try {
      readSync(fd, cabecera, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    return !firmas.some((f) => f.every((b, i) => cabecera[i] === b));
  });
  if (invalido) {
    for (const a of lista) rmSync(a.path, { force: true });
    throw new ProblemaException(
      'tipo-no-soportado',
      `El contenido de "${invalido.originalname}" no corresponde a un archivo ${extname(invalido.originalname).toLowerCase()} válido.`,
    );
  }
  return lista.map((a) => a.filename);
}

export function tipoMime(nombre: string) {
  const ext = nombre.split('.').pop()?.toLowerCase();
  return (
    {
      pdf: 'application/pdf',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }[ext ?? ''] ?? 'application/octet-stream'
  );
}
