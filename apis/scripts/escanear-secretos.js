#!/usr/bin/env node
/**
 * npm run secretos:escanear — revisa los archivos del proyecto en busca de secretos expuestos
 * (apartado 7.11.4): claves privadas, tokens JWT, secretos de clientes y contraseñas en claro.
 * Respeta las mismas exclusiones que .gitleaks.toml (material de prueba y apis/secretos/, que no se versiona).
 * Termina con código 1 si encuentra algo.
 */
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..', '..');
const EXCLUIR = [/(^|\/)node_modules\//, /(^|\/)\.git\//, /(^|\/)\.next\//, /(^|\/)dist\//, /^apis\/secretos\//,
  /^apis\/tests\/fixtures\/pki-pruebas\//, /package-lock\.json$/, /(^|\/)uploads(-pruebas)?\//, /\.(png|jpg|jpeg|ico|pdf|xlsx|docx|zip|gz)$/i,
  /^tickets-backend-main\//, /^Claude outputs\//,
  /(^|\/)\.env(\.local)?$/ /* archivos locales generados por npm run configurar; no se versionan */];
const REGLAS = [
  { id: 'clave-privada', re: /-----BEGIN (?:EC |RSA |ENCRYPTED )?PRIVATE KEY-----/ },
  { id: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}/ },
  { id: 'secreto-cliente', re: /(?:client[_-]?secret|KEYCLOAK_ADMIN_CLIENT_SECRET|OIDC_CLIENT_SECRET|SESSION_SECRET)\s*[:=]\s*['"]?(?!\$\{)[A-Za-z0-9_\-]{16,}/i },
  { id: 'password-en-claro', re: /(?:POSTGRES_PASSWORD|KC_DB_PASSWORD|KC_BOOTSTRAP_ADMIN_PASSWORD)\s*[:=]\s*['"]?(?!\$)[^\s'"]{6,}/ },
  { id: 'aws', re: /\bAKIA[0-9A-Z]{16}\b/ },
];

function* archivos(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    const rel = path.relative(RAIZ, abs).split(path.sep).join('/') + (e.isDirectory() ? '/' : '');
    if (EXCLUIR.some((r) => r.test(rel))) continue;
    if (e.isDirectory()) yield* archivos(abs);
    else if (e.isFile() && fs.statSync(abs).size < 2_000_000) yield { abs, rel };
  }
}

const hallazgos = [];
let revisados = 0;
for (const { abs, rel } of archivos(RAIZ)) {
  revisados += 1;
  const lineas = fs.readFileSync(abs, 'utf8').split('\n');
  lineas.forEach((l, i) => {
    if (l.includes('gitleaks:allow')) return; // excepción revisada y documentada en la misma línea
    for (const r of REGLAS) if (r.re.test(l)) hallazgos.push({ archivo: rel, linea: i + 1, regla: r.id, texto: l.trim().slice(0, 80) });
  });
}
if (hallazgos.length) {
  console.error(`✗ ${hallazgos.length} posibles secretos en ${revisados} archivos:`);
  for (const h of hallazgos) console.error(`  ${h.archivo}:${h.linea} [${h.regla}] ${h.texto}`);
  process.exit(1);
}
console.log(`✔ Sin secretos expuestos en ${revisados} archivos revisados.`);
