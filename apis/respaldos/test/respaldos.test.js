'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('stream');
const { createWriteStream, mkdtempSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } = require('fs');
const { tmpdir } = require('os');
const { join } = require('path');
const { cifrar, descifrar, huellasArchivo, claveMaestra } = require('../lib/cifrado');
const { aConservar, nombreDe } = require('../lib/retencion');
const { firmar, verificarFirma } = require('../lib/firma');
const { verificar } = require('../restaurar');

const PKI = join(__dirname, '..', '..', 'tests', 'fixtures', 'pki-pruebas');
const DBA = 'a'.repeat(64);
const RSI = 'b'.repeat(64);
const ITER = 1000; // en las pruebas se reduce el costo de PBKDF2; en producción son 210 000
const dir = () => mkdtempSync(join(tmpdir(), 'resp-'));
const contenido = Buffer.from('COPY ticket FROM stdin;\n1\tImpresora sin tóner\n'.repeat(500));

async function cifrarEn(d, nombre = 'tickets.dump', clave = claveMaestra(DBA, RSI)) {
  const ruta = join(d, `${nombre}.enc`);
  const r = await cifrar(Readable.from([contenido]), ruta, clave, nombre, ITER);
  return { ruta, r };
}

async function descifrarDe(ruta, clave, nombre = 'tickets.dump') {
  const destino = join(dir(), 'salida');
  const r = await descifrar(ruta, createWriteStream(destino), clave, nombre, ITER);
  return { r, datos: readFileSync(destino) };
}

test('AES-256-GCM: cifra y descifra el contenido exacto; el archivo cifrado no contiene texto claro', async () => {
  const { ruta, r } = await cifrarEn(dir());
  const archivo = readFileSync(ruta);
  assert.equal(archivo.subarray(0, 8).toString(), 'DNYRES01');
  assert.ok(!archivo.includes(Buffer.from('Impresora')));
  assert.equal(r.cifrado.bytes, archivo.length);
  const h = await huellasArchivo(ruta);
  assert.equal(h.sha512, r.cifrado.sha512);
  assert.equal(h.sha256, r.cifrado.sha256);
  const { datos, r: o } = await descifrarDe(ruta, claveMaestra(DBA, RSI));
  assert.deepEqual(datos, contenido);
  assert.equal(o.sha512, r.original.sha512);
});

test('una sola parte de la clave (o una clave incorrecta) no descifra', async () => {
  const { ruta } = await cifrarEn(dir());
  assert.throws(() => claveMaestra(DBA, ''), /dos partes/);
  await assert.rejects(descifrarDe(ruta, claveMaestra(DBA, 'c'.repeat(64))), /clave incorrecta o archivo alterado/);
});

test('un bit alterado en el archivo cifrado se detecta (etiqueta GCM)', async () => {
  const { ruta } = await cifrarEn(dir());
  const b = readFileSync(ruta);
  b[200] ^= 0x01;
  writeFileSync(ruta, b);
  await assert.rejects(descifrarDe(ruta, claveMaestra(DBA, RSI)), /clave incorrecta o archivo alterado/);
});

test('un archivo no puede hacerse pasar por otro (nombre lógico autenticado)', async () => {
  const { ruta } = await cifrarEn(dir(), 'activos.dump');
  await assert.rejects(descifrarDe(ruta, claveMaestra(DBA, RSI), 'tickets.dump'), /archivo alterado/);
});

test('firma ECDSA P-384 del manifiesto: válida, emitida por la CA y detecta alteraciones', () => {
  const m = Buffer.from('{"respaldo":"20261115T120000Z"}\n');
  const sig = firmar(m, join(PKI, 'firma-pruebas.key'));
  const cert = readFileSync(join(PKI, 'firma-pruebas.crt'), 'utf8');
  const ca = readFileSync(join(PKI, 'ca-pruebas.crt'), 'utf8');
  const ok = verificarFirma(m, sig, cert, ca);
  assert.equal(ok.firmaValida, true);
  assert.equal(ok.cadenaValida, true);
  assert.equal(verificarFirma(Buffer.from('{"respaldo":"20261115T120001Z"}\n'), sig, cert, ca).firmaValida, false);
});

test('verificar(): firma y huellas de una carpeta de respaldo; detecta un archivo reemplazado', async () => {
  const d = dir();
  const { r } = await cifrarEn(d);
  const manifiesto = { respaldo: 'x', archivos: [{ nombre: 'tickets.dump.enc', sha256: r.cifrado.sha256, sha512: r.cifrado.sha512 }] };
  const texto = Buffer.from(JSON.stringify(manifiesto));
  writeFileSync(join(d, 'manifiesto.json'), texto);
  writeFileSync(join(d, 'manifiesto.json.sig'), firmar(texto, join(PKI, 'firma-pruebas.key')));
  copyFileSync(join(PKI, 'firma-pruebas.crt'), join(d, 'firma-respaldos.crt'));
  assert.equal((await verificar(d, join(PKI, 'ca-pruebas.crt'))).correcto, true);
  await cifrarEn(d); // otro contenido cifrado con el mismo nombre (otra sal/IV) → huellas distintas
  const v = await verificar(d, join(PKI, 'ca-pruebas.crt'));
  assert.equal(v.correcto, false);
  assert.equal(v.archivos[0].sha512, false);
});

test('retención: 48 h completas, luego uno por día (30), semana (8) y mes (12)', () => {
  const ahora = new Date('2026-11-15T12:00:00Z');
  const nombres = [];
  for (let h = 0; h < 24 * 400; h += 6) nombres.push(nombreDe(new Date(ahora - h * 3_600_000)));
  const c = aConservar(nombres, ahora);
  const ultimas48 = nombres.filter((n) => ahora - new Date(n.replace(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/, '$1-$2-$3T$4:$5:$6Z')) <= 48 * 3_600_000);
  for (const n of ultimas48) assert.ok(c.has(n));
  assert.ok(c.size < 48 / 6 + 1 + 30 + 8 + 13);
  assert.ok(!c.has(nombres[nombres.length - 1]) || nombres.length === 1);
  assert.ok(aConservar([nombreDe(new Date('2020-01-01T00:00:00Z'))], ahora).size === 1, 'nunca borra el último respaldo');
  mkdirSync(join(dir(), 'x'));
});
