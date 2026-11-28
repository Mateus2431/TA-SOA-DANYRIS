import { createServer, Server } from 'net';

/**
 * Cadena de prueba EICAR (no es malware: es el archivo estándar para probar antivirus). Se arma al
 * ejecutar, invertida en el código fuente, para que el antivirus del equipo no ponga en cuarentena
 * este archivo de pruebas.
 */
export const EICAR = ['*H+H$!ELIF-TSET-SURIVITNA-DRADNATS-RACIE$}7)CC7)^P(45XZP\\4[PA@%P!O5X']
  .join('')
  .split('')
  .reverse()
  .join('');

/**
 * clamd de prueba: implementa el protocolo INSTREAM y responde "FOUND" si el flujo contiene la cadena
 * EICAR (también dentro de un ZIP sin compresión, como un .docx) y "OK" en otro caso.
 */
export class ClamdFalso {
  private servidor?: Server;
  analizados = 0;

  constructor(readonly puerto = 39125) {}

  async iniciar() {
    this.servidor = createServer((socket) => {
      let buffer = Buffer.alloc(0);
      const datos: Buffer[] = [];
      let comando = false;
      socket.on('data', (d) => {
        buffer = Buffer.concat([buffer, d]);
        if (!comando) {
          const fin = buffer.indexOf(0);
          if (fin < 0) return;
          comando = true;
          buffer = buffer.subarray(fin + 1);
        }
        while (buffer.length >= 4) {
          const n = buffer.readUInt32BE(0);
          if (n === 0) {
            this.analizados++;
            const contenido = Buffer.concat(datos).toString('latin1');
            socket.end(contenido.includes(EICAR) ? 'stream: Win.Test.EICAR_HDB-1 FOUND\0' : 'stream: OK\0');
            return;
          }
          if (buffer.length < 4 + n) return;
          datos.push(buffer.subarray(4, 4 + n));
          buffer = buffer.subarray(4 + n);
        }
      });
    });
    await new Promise<void>((r) => this.servidor!.listen(this.puerto, '127.0.0.1', r));
  }

  async detener() {
    await new Promise<void>((r) => (this.servidor ? this.servidor.close(() => r()) : r()));
  }
}

/** ZIP mínimo sin compresión (método "stored") con un único archivo: sirve como .docx de prueba. */
export function zipConArchivo(nombre: string, contenido: Buffer): Buffer {
  const { crc32 } = require('zlib') as { crc32: (b: Buffer) => number };
  const crc = crc32(contenido);
  const n = Buffer.from(nombre, 'latin1');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(10, 4);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(contenido.length, 18);
  local.writeUInt32LE(contenido.length, 22);
  local.writeUInt16LE(n.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(10, 6);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(contenido.length, 20);
  central.writeUInt32LE(contenido.length, 24);
  central.writeUInt16LE(n.length, 28);
  const inicioCentral = local.length + n.length + contenido.length;
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(1, 8);
  fin.writeUInt16LE(1, 10);
  fin.writeUInt32LE(central.length + n.length, 12);
  fin.writeUInt32LE(inicioCentral, 16);
  return Buffer.concat([local, n, contenido, central, n, fin]);
}
