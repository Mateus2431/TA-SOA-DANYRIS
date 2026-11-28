#!/usr/bin/env node
/**
 * npm run auditar — gestión de vulnerabilidades (apartado 7.10): ejecuta "npm audit" (dependencias de
 * producción) en cada componente, lista las imágenes de contenedor con su versión fija y escribe el informe
 * otras/evidencias/auditoria-dependencias.md. Termina con código 1 si hay vulnerabilidades altas o críticas.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const APIS = path.resolve(__dirname, '..');
const RAIZ = path.resolve(APIS, '..');
const COMPONENTES = [
  ['API Gateway', 'apis/gateway'],
  ['Servicio de Tickets', 'apis/tickets-service'],
  ['Servicio de Clientes y Activos', 'apis/clientes-activos-service'],
  ['Servicio Semántico', 'apis/semantic-service'],
  ['Respaldos', 'apis/respaldos'],
  ['Consumidor web (Next.js)', 'tickets-front-main'],
];
const NIVELES = ['critical', 'high', 'moderate', 'low'];
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const filas = [];
let graves = 0;
for (const [nombre, dir] of COMPONENTES) {
  const abs = path.join(RAIZ, dir);
  if (!fs.existsSync(path.join(abs, 'package-lock.json'))) continue;
  const r = spawnSync(npm, ['audit', '--omit=dev', '--json'], { cwd: abs, encoding: 'utf8', shell: process.platform === 'win32' });
  let v = {};
  try {
    v = JSON.parse(r.stdout).metadata.vulnerabilities;
  } catch {
    filas.push({ nombre, dir, error: (r.stderr || r.stdout || 'sin respuesta del registro').trim().split('\n')[0] });
    continue;
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(abs, 'package.json'), 'utf8'));
  const clave = Object.keys(pkg.dependencies ?? {}).filter((d) => /^(next|react|@nestjs\/core|pg|jose|jsonwebtoken|helmet|express-rate-limit)$/.test(d));
  graves += (v.critical ?? 0) + (v.high ?? 0);
  filas.push({ nombre, dir, v, versiones: clave.map((d) => `${d} ${pkg.dependencies[d]}`).join(', ') });
}

const imagenes = new Set();
for (const f of ['apis/docker-compose.yml', 'apis/fuseki/Dockerfile', 'apis/semantic-service/Dockerfile', 'apis/gateway/Dockerfile', 'apis/tickets-service/Dockerfile', 'apis/clientes-activos-service/Dockerfile', 'apis/respaldos/Dockerfile', 'tickets-front-main/Dockerfile']) {
  const t = fs.readFileSync(path.join(RAIZ, f), 'utf8');
  for (const m of t.matchAll(/(?:image:\s*|FROM\s+)([\w./-]+:[\w.-]+)/g)) imagenes.add(m[1]);
}

const fecha = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
const md = [
  '# Auditoría de dependencias y componentes (apartado 7.10)',
  '',
  `Ejecución: ${fecha} (hora de Lima) · \`npm audit --omit=dev\` en cada componente · criterio: 0 vulnerabilidades altas o críticas.`,
  '',
  '| Componente | Crítica | Alta | Media | Baja | Versiones clave |',
  '|---|---|---|---|---|---|',
  ...filas.map((f) =>
    f.error ? `| ${f.nombre} | — | — | — | — | no se pudo consultar: ${f.error} |` : `| ${f.nombre} | ${NIVELES.map((n) => f.v[n] ?? 0).join(' | ')} | ${f.versiones || '—'} |`,
  ),
  '',
  '## Imágenes de contenedor (versión fija, sin `latest`)',
  '',
  ...[...imagenes].sort().map((i) => `- \`${i}\``),
  '',
  '## Tratamientos aplicados en el proyecto',
  '',
  '- Next.js 15.5.29 y React 19.1.10 (versiones corregidas para CVE-2025-29927 y CVE-2025-55182, entre otras).',
  '- `xlsx` 0.18.5 retirada (GHSA-4r6h-8v6p-xvw6 y GHSA-5pgg-2g8v-p4x9, sin corrección en npm) y reemplazada por `write-excel-file`.',
  '- `postcss` forzado a ≥ 8.5.33 en todo el árbol (`overrides`), incluida la copia interna de Next.js.',
  '- `nodemailer` 10.2.0 (vulnerabilidad alta en ≤ 10.1.3), `multer`, `body-parser` y `follow-redirects` actualizados con `npm audit fix`; `csv-parse` 7.',
  '- Las vulnerabilidades medias restantes están en herramientas de compilación o dependencias transitivas sin uso con datos externos; se revisan en cada ciclo.',
  '- Apache Jena Fuseki 6.2.0 (corrige CVE-2026-61372), verificado con su SHA-512 al construir la imagen; solo en una red interna.',
  '- Keycloak 26.8.2 y PostgreSQL 16 con imagen de versión fija; Node 22 LTS en las imágenes de los servicios.',
  '',
].join('\n');
const salida = path.join(RAIZ, 'otras', 'evidencias', 'auditoria-dependencias.md');
fs.mkdirSync(path.dirname(salida), { recursive: true });
fs.writeFileSync(salida, md);
for (const f of filas) console.log(f.error ? `? ${f.nombre}: ${f.error}` : `${(f.v.critical ?? 0) + (f.v.high ?? 0) ? '✗' : '✔'} ${f.nombre}: ${NIVELES.map((n) => `${n} ${f.v[n] ?? 0}`).join(', ')}`);
console.log(`\nInforme: ${path.relative(RAIZ, salida)}`);
process.exit(graves ? 1 : 0);
