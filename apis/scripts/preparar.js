#!/usr/bin/env node
/**
 * npm run preparar  [-- --renovar]
 *
 * Prepara los secretos del entorno Docker en apis/secretos/ (carpeta excluida del repositorio):
 *  - PKI del laboratorio con OpenSSL: CA raíz, certificados TLS de cada servicio y de firma digital;
 *  - contraseñas de las bases, secretos de los clientes de Keycloak, clave de sesión del BFF y las dos
 *    partes de la clave de cifrado de respaldos.
 *
 * Usa el OpenSSL del equipo si existe (Linux, macOS, Git Bash en Windows); si no, ejecuta el mismo
 * script dentro de un contenedor alpine con OpenSSL (solo requiere Docker Desktop).
 * Es idempotente: lo que ya existe no se toca (--renovar vuelve a emitir los certificados).
 *
 * También genera las credenciales del monitoreo (Wazuh, perfil "monitoreo" de Docker Compose) en
 * apis/secretos/wazuh/: wazuh.env (contraseñas aleatorias), internal_users.yml (hash bcrypt para el
 * indexador) y wazuh.yml (conexión del dashboard con la API del manager).
 */
const { spawnSync } = require('child_process');
const { randomBytes } = require('crypto');
const { chmodSync, existsSync, mkdirSync, writeFileSync } = require('fs');
const { join, resolve } = require('path');

const raiz = resolve(__dirname, '..');
const secretos = join(raiz, 'secretos');
const script = join(raiz, 'seguridad', 'pki', 'generar-pki.sh');
const renovar = process.argv.includes('--renovar') ? ['--renovar'] : [];
const IMAGEN_OPENSSL = 'alpine:3.22';

const disponible = (cmd, args) => spawnSync(cmd, args, { stdio: 'ignore', shell: false }).status === 0;

mkdirSync(secretos, { recursive: true });
console.log('Preparando secretos y certificados en apis/secretos/ …');

let r;
if (disponible('sh', ['-c', 'exit 0']) && disponible('openssl', ['version'])) {
  const v = spawnSync('openssl', ['version'], { encoding: 'utf8' }).stdout.trim();
  console.log(`  con ${v} del equipo`);
  r = spawnSync('sh', [script, secretos, ...renovar], { stdio: 'inherit' });
} else if (disponible('docker', ['version'])) {
  console.log(`  OpenSSL no está instalado: se usa un contenedor ${IMAGEN_OPENSSL}`);
  r = spawnSync(
    'docker',
    [
      'run', '--rm',
      '-v', `${join(raiz, 'seguridad', 'pki')}:/pki:ro`,
      '-v', `${secretos}:/secretos`,
      IMAGEN_OPENSSL,
      'sh', '-c', `apk add --no-cache openssl >/dev/null && openssl version && sh /pki/generar-pki.sh /secretos ${renovar.join(' ')}`,
    ],
    { stdio: 'inherit' },
  );
} else {
  console.error('Se necesita OpenSSL (o Docker Desktop en ejecución) para generar los certificados.');
  process.exit(1);
}
if (r.status !== 0) process.exit(r.status ?? 1);

const ca = join(secretos, 'pki', 'ca.crt');
if (!existsSync(ca)) {
  console.error('No se generó la CA del laboratorio.');
  process.exit(1);
}

prepararWazuh(join(secretos, 'wazuh'));

/**
 * Contraseña aleatoria que cumple la política de la API de Wazuh (mayúscula, minúscula, dígito y uno
 * de los símbolos .*+?-) y no necesita comillas en YAML ni en archivos .env.
 */
function claveWazuh() {
  return `Dy${randomBytes(18).toString('hex')}.-9`;
}

function prepararWazuh(dir) {
  mkdirSync(dir, { recursive: true });
  const env = join(dir, 'wazuh.env');
  if (existsSync(env)) return;
  let bcrypt;
  try {
    bcrypt = require('bcryptjs');
  } catch {
    console.error('Falta la dependencia bcryptjs: ejecute "npm install" en la carpeta apis y vuelva a intentarlo.');
    process.exit(1);
  }
  const indexador = claveWazuh();
  const dashboard = claveWazuh();
  const api = claveWazuh();
  writeFileSync(
    env,
    [
      '# Generado por npm run preparar (no se sube al repositorio). Lo usan los servicios del perfil "monitoreo".',
      'INDEXER_USERNAME=admin',
      `INDEXER_PASSWORD=${indexador}`,
      'DASHBOARD_USERNAME=kibanaserver',
      `DASHBOARD_PASSWORD=${dashboard}`,
      'API_USERNAME=wazuh-wui',
      `API_PASSWORD=${api}`,
      '',
    ].join('\n'),
  );
  // Usuarios internos del indexador: solo los dos que usa el stack (sin las cuentas de demostración).
  writeFileSync(
    join(dir, 'internal_users.yml'),
    `---
_meta:
  type: "internalusers"
  config_version: 2

admin:
  hash: "${bcrypt.hashSync(indexador, 12)}"
  reserved: true
  backend_roles:
  - "admin"
  description: "Administrador del indexador (Filebeat del manager y scripts de alertas)"

kibanaserver:
  hash: "${bcrypt.hashSync(dashboard, 12)}"
  reserved: true
  description: "Cuenta de servicio del dashboard"
`,
  );
  writeFileSync(
    join(dir, 'wazuh.yml'),
    `hosts:
  - danyris:
      url: "https://wazuh.manager"
      port: 55000
      username: wazuh-wui
      password: "${api}"
      run_as: false
`,
  );
  for (const f of ['wazuh.env', 'internal_users.yml', 'wazuh.yml']) chmodSync(join(dir, f), 0o644);
  console.log('  credenciales del monitoreo (Wazuh) en secretos/wazuh/');
}
console.log(`
Listo. Para que el navegador confíe en https://localhost:4443, :3443 y :8443 importa la CA del laboratorio:
  ${ca}
  · Windows: doble clic → Instalar certificado → Usuario actual → "Entidades de certificación raíz de confianza"
  · macOS:   Acceso a Llaveros → Sistema → importar y marcar "Confiar siempre"
  · Firefox: Ajustes → Privacidad y seguridad → Certificados → Importar (Autoridades)
Después: docker compose up --build
Monitoreo (Wazuh, opcional, ~4 GB de RAM): docker compose --profile monitoreo up -d
  → https://localhost:5601 (usuario admin; contraseña INDEXER_PASSWORD de secretos/wazuh/wazuh.env)`);
