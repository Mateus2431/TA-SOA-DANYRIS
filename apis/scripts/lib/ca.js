/**
 * Los scripts de pruebas hablan con Keycloak, el gateway y el consumidor web por HTTPS. Sus certificados
 * los emite la CA del laboratorio (apis/secretos/pki/ca.crt, creada con npm run preparar), así que el
 * proceso de Node debe confiar en ella. NODE_EXTRA_CA_CERTS solo se lee al iniciar Node: si falta, el
 * script se vuelve a ejecutar a sí mismo con la variable definida.
 */
const { spawnSync } = require('child_process');
const { existsSync, readFileSync, writeFileSync } = require('fs');
const os = require('os');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..', '..');
const CA = path.join(RAIZ, 'secretos', 'pki', 'ca.crt');

function confiarEnCaDelLaboratorio() {
  if (process.env.DANYRIS_CA_CARGADA || !existsSync(CA)) return;
  let archivo = CA;
  const previo = process.env.NODE_EXTRA_CA_CERTS;
  if (previo && existsSync(previo) && path.resolve(previo) !== CA) {
    // Se conserva la CA adicional que ya tuviera el equipo (proxy corporativo, etc.).
    archivo = path.join(os.tmpdir(), 'danyris-ca-combinada.pem');
    writeFileSync(archivo, `${readFileSync(previo, 'utf8').trim()}\n${readFileSync(CA, 'utf8')}`);
  }
  const r = spawnSync(process.execPath, process.argv.slice(1), {
    stdio: 'inherit',
    env: { ...process.env, NODE_EXTRA_CA_CERTS: archivo, DANYRIS_CA_CARGADA: '1' },
  });
  process.exit(r.status ?? 1);
}

/** Lee un secreto generado por npm run preparar (apis/secretos/claves/<nombre>.txt). */
function secretoLocal(nombre) {
  const archivo = path.join(RAIZ, 'secretos', 'claves', `${nombre}.txt`);
  return existsSync(archivo) ? readFileSync(archivo, 'utf8').trim() : undefined;
}

module.exports = { confiarEnCaDelLaboratorio, secretoLocal, CA, RAIZ };
