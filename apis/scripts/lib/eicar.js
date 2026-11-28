/**
 * Archivo de prueba antimalware EICAR (estándar de la industria, NO es malware) empaquetado en un ZIP sin
 * compresión con extensión .docx: pasa la verificación de tipo de la API (los .docx son contenedores ZIP)
 * y el antivirus lo detecta dentro del paquete. La cadena se arma al ejecutar, invertida en el código, para
 * que el antivirus del equipo no ponga en cuarentena este script; nunca se escribe en el disco.
 */
const { crc32 } = require('zlib');

const EICAR = '*H+H$!ELIF-TSET-SURIVITNA-DRADNATS-RACIE$}7)CC7)^P(45XZP\\4[PA@%P!O5X'.split('').reverse().join('');

function zipConArchivo(nombre, contenido) {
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
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(1, 8);
  fin.writeUInt16LE(1, 10);
  fin.writeUInt32LE(central.length + n.length, 12);
  fin.writeUInt32LE(local.length + n.length + contenido.length, 16);
  return Buffer.concat([local, n, contenido, central, n, fin]);
}

/** .docx de prueba con eicar.com dentro (lo detecta ClamAV como Win.Test.EICAR_HDB-1). */
const docxEicar = () => zipConArchivo('eicar.com', Buffer.from(EICAR, 'latin1'));

module.exports = { EICAR, zipConArchivo, docxEicar };
