'use strict';
/**
 * Formato de archivo cifrado de los respaldos DANYRIS (apartados 7.8.2 y 7.9.3 del plan de seguridad).
 *
 *   ┌──────────────┬───────────┬──────────┬─────────────────────────┬────────────┐
 *   │ "DNYRES01" 8 │ sal 16 B  │ IV 12 B  │ datos cifrados (AES-GCM)│ etiqueta 16│
 *   └──────────────┴───────────┴──────────┴─────────────────────────┴────────────┘
 *
 * - Cifrado autenticado AES-256-GCM (permitido por la Tabla 7.8.2; el modo GCM detecta cualquier
 *   alteración: la restauración falla si cambia un solo bit o si la clave no es la correcta).
 * - Clave derivada con PBKDF2-HMAC-SHA-512 y 210 000 iteraciones a partir de las dos partes que
 *   guardan los custodios (DBA y RSI): ninguna parte sola permite descifrar.
 * - Sal e IV aleatorios por archivo; la cabecera y el nombre lógico van como datos asociados (AAD),
 *   así un archivo no puede hacerse pasar por otro del mismo respaldo.
 */
const { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes, createHash } = require('crypto');
const { createReadStream, createWriteStream, openSync, readSync, fstatSync, closeSync } = require('fs');
const { Transform, Writable } = require('stream');
const { pipeline } = require('stream/promises');

const MAGIA = Buffer.from('DNYRES01', 'ascii');
const ITERACIONES = 210_000;
const LONG_CABECERA = MAGIA.length + 16 + 12;
const LONG_ETIQUETA = 16;
const ALGORITMO = 'AES-256-GCM';
const KDF = 'PBKDF2-HMAC-SHA-512';

/** Une las dos partes de la clave (custodios DBA y RSI). */
function claveMaestra(parteDba, parteRsi) {
  if (!parteDba || !parteRsi || parteDba.length < 32 || parteRsi.length < 32) {
    throw new Error('Se requieren las dos partes de la clave de respaldos (mínimo 32 caracteres cada una).');
  }
  return Buffer.from(`${parteDba.trim()}:${parteRsi.trim()}`, 'utf8');
}

const derivar = (maestra, sal, iteraciones = ITERACIONES) => pbkdf2Sync(maestra, sal, iteraciones, 32, 'sha512');

/** Calcula SHA-256 y SHA-512 de lo que pasa por el flujo. */
class Huellas extends Transform {
  constructor() {
    super();
    this.h256 = createHash('sha256');
    this.h512 = createHash('sha512');
    this.bytes = 0;
  }
  _transform(trozo, _enc, cb) {
    this.h256.update(trozo);
    this.h512.update(trozo);
    this.bytes += trozo.length;
    cb(null, trozo);
  }
  resultado() {
    return { bytes: this.bytes, sha256: this.h256.digest('hex'), sha512: this.h512.digest('hex') };
  }
}

/**
 * Cifra un flujo de entrada en `destino`. Devuelve tamaño y huellas del archivo cifrado
 * (SHA-256 y SHA-512) y del contenido original (SHA-512, para comprobar la restauración).
 */
async function cifrar(entrada, destino, maestra, nombreLogico, iteraciones = ITERACIONES) {
  const sal = randomBytes(16);
  const iv = randomBytes(12);
  const cabecera = Buffer.concat([MAGIA, sal, iv]);
  const cifrador = createCipheriv('aes-256-gcm', derivar(maestra, sal, iteraciones), iv);
  cifrador.setAAD(Buffer.concat([cabecera, Buffer.from(nombreLogico, 'utf8')]));
  const original = new Huellas();
  // Las huellas del archivo cifrado cubren todo su contenido: cabecera + datos cifrados + etiqueta.
  const archivo = new Huellas();
  archivo.h256.update(cabecera);
  archivo.h512.update(cabecera);
  archivo.bytes = cabecera.length;
  const agregarEtiqueta = new Transform({
    transform(t, _e, cb) {
      cb(null, t);
    },
    flush(cb) {
      cb(null, cifrador.getAuthTag());
    },
  });
  const salida = createWriteStream(destino, { mode: 0o600 });
  salida.write(cabecera);
  await pipeline(entrada, original, cifrador, agregarEtiqueta, archivo, salida);
  return { cifrado: archivo.resultado(), original: original.resultado() };
}

/** Lee la cabecera y la etiqueta de un archivo cifrado. */
function leerSobre(ruta) {
  const fd = openSync(ruta, 'r');
  try {
    const { size } = fstatSync(fd);
    if (size < LONG_CABECERA + LONG_ETIQUETA) throw new Error('archivo incompleto');
    const cabecera = Buffer.alloc(LONG_CABECERA);
    readSync(fd, cabecera, 0, LONG_CABECERA, 0);
    if (!cabecera.subarray(0, MAGIA.length).equals(MAGIA)) throw new Error('no es un respaldo cifrado de DANYRIS');
    const etiqueta = Buffer.alloc(LONG_ETIQUETA);
    readSync(fd, etiqueta, 0, LONG_ETIQUETA, size - LONG_ETIQUETA);
    return { cabecera, sal: cabecera.subarray(8, 24), iv: cabecera.subarray(24, 36), etiqueta, size };
  } finally {
    closeSync(fd);
  }
}

/**
 * Descifra `ruta` hacia el flujo `salida`. Si la clave es incorrecta o el archivo fue alterado,
 * la verificación de la etiqueta GCM falla al final y se rechaza la promesa.
 */
async function descifrar(ruta, salida, maestra, nombreLogico, iteraciones = ITERACIONES) {
  const s = leerSobre(ruta);
  const d = createDecipheriv('aes-256-gcm', derivar(maestra, s.sal, iteraciones), s.iv);
  d.setAAD(Buffer.concat([s.cabecera, Buffer.from(nombreLogico, 'utf8')]));
  d.setAuthTag(s.etiqueta);
  const original = new Huellas();
  const datos = createReadStream(ruta, { start: LONG_CABECERA, end: s.size - LONG_ETIQUETA - 1 });
  try {
    await pipeline(datos, d, original, salida);
  } catch (e) {
    if (/unable to authenticate|auth/i.test(e.message)) {
      throw new Error('la etiqueta de autenticación no coincide: clave incorrecta o archivo alterado');
    }
    throw e;
  }
  return original.resultado();
}

/** Huellas SHA-256 y SHA-512 de un archivo completo. */
async function huellasArchivo(ruta) {
  const h = new Huellas();
  await pipeline(createReadStream(ruta), h, new Writable({ write: (_c, _e, cb) => cb() }));
  return h.resultado();
}

module.exports = { cifrar, descifrar, huellasArchivo, claveMaestra, ITERACIONES, ALGORITMO, KDF, MAGIA };
