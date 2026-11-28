#!/usr/bin/env node
/**
 * npm run trivy [-- --todas]
 *
 * Análisis de vulnerabilidades de las imágenes de Docker (apartado 7.10.5, Tabla 55: "Análisis de
 * imágenes de Docker — Trivy — en cada construcción de imagen y de forma semanal"). Analiza con Trivy las
 * imágenes del docker-compose.yml (las construidas y las oficiales) y resume las vulnerabilidades ALTAS y
 * CRÍTICAS que tienen corrección disponible. Con --todas incluye también las del perfil "monitoreo".
 *
 * Trivy se ejecuta en un contenedor (aquasec/trivy) con acceso al socket de Docker. Se fija la versión
 * 0.69.3: las 0.69.4 a 0.69.6 publicadas en marzo de 2026 fueron comprometidas (CVE-2026-33634).
 *
 * Deja en otras/evidencias/trivy/: <imagen>.json (resultado completo) e informe-trivy.md.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..');
const SALIDA = path.join(RAIZ, '..', 'otras', 'evidencias', 'trivy');
const TRIVY = 'aquasec/trivy:0.69.3';
const SOCKET = process.platform === 'win32' ? '//var/run/docker.sock:/var/run/docker.sock' : '/var/run/docker.sock:/var/run/docker.sock';

const docker = (args, opciones = {}) => spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, cwd: RAIZ, ...opciones });

function imagenes() {
  const perfiles = process.argv.includes('--todas') ? ['--profile', 'monitoreo', '--profile', 'restauracion'] : [];
  const r = docker(['compose', ...perfiles, 'config', '--images']);
  if (r.status !== 0) throw new Error(`docker compose config falló: ${r.stderr.trim()}`);
  return [...new Set(r.stdout.split('\n').map((l) => l.trim()).filter(Boolean))].sort();
}

function analizar(imagen) {
  const existe = docker(['image', 'inspect', imagen]).status === 0;
  if (!existe) return { imagen, error: 'la imagen no existe localmente (ejecute docker compose build / pull)' };
  console.log(`  analizando ${imagen}…`);
  const r = docker([
    'run', '--rm', '-v', SOCKET, '-v', 'danyris-trivy-cache:/root/.cache/', TRIVY,
    'image', '--quiet', '--scanners', 'vuln', '--severity', 'HIGH,CRITICAL', '--ignore-unfixed', '--format', 'json', imagen,
  ]);
  if (r.status !== 0) return { imagen, error: (r.stderr || r.stdout).trim().split('\n').slice(-1)[0] };
  const datos = JSON.parse(r.stdout);
  fs.writeFileSync(path.join(SALIDA, `${imagen.replace(/[/:]/g, '_')}.json`), JSON.stringify(datos, null, 2));
  const vulns = (datos.Results ?? []).flatMap((res) =>
    (res.Vulnerabilities ?? []).map((v) => ({ objetivo: res.Target, tipo: res.Type, id: v.VulnerabilityID, paquete: v.PkgName, instalada: v.InstalledVersion, corregida: v.FixedVersion, severidad: v.Severity, titulo: (v.Title ?? '').slice(0, 90) })),
  );
  return { imagen, so: `${datos.Metadata?.OS?.Family ?? '?'} ${datos.Metadata?.OS?.Name ?? ''}`.trim(), vulns };
}

/** Recomendación según dónde está la vulnerabilidad. */
function recomendar(r) {
  if (r.error) return 'Construir o descargar la imagen y repetir.';
  if (r.vulns.length === 0) return 'Ninguna acción.';
  const so = r.vulns.some((v) => !['node-pkg', 'jar', 'gobinary', 'python-pkg'].includes(v.tipo));
  const app = r.vulns.some((v) => ['node-pkg', 'jar', 'gobinary', 'python-pkg'].includes(v.tipo));
  const partes = [];
  if (so) partes.push('reconstruir con la imagen base actualizada (docker compose build --pull) o subir la etiqueta de la imagen');
  if (app) partes.push('actualizar las dependencias señaladas (npm audit fix / versión corregida) o la versión de la imagen oficial');
  return `${partes.join('; ')}; plazo según la Tabla 54 (crítica 7 días, alta 30 días).`;
}

function main() {
  if (docker(['version']).status !== 0) {
    console.error('Docker Desktop no está en ejecución.');
    process.exit(1);
  }
  fs.mkdirSync(SALIDA, { recursive: true });
  console.log(`Trivy ${TRIVY} — imágenes de docker-compose.yml`);
  const resultados = imagenes().map(analizar);

  const fecha = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
  const total = (sev) => resultados.reduce((n, r) => n + (r.vulns ?? []).filter((v) => v.severidad === sev).length, 0);
  const md = [
    '# Análisis de vulnerabilidades de las imágenes de Docker (Trivy)',
    '',
    `Ejecución: ${fecha} (hora de Lima) · ${TRIVY} · \`npm run trivy\` · criterio: severidad ALTA o CRÍTICA con corrección disponible (\`--ignore-unfixed\`)`,
    '',
    'Controles 8.8 (gestión de vulnerabilidades técnicas) y 8.19 (instalación de software) · apartado 7.10 del plan.',
    '',
    '| Imagen | Sistema base | Críticas | Altas | Acción recomendada |',
    '|---|---|---|---|---|',
    ...resultados.map((r) =>
      r.error
        ? `| ${r.imagen} | — | — | — | ${r.error} |`
        : `| ${r.imagen} | ${r.so} | ${r.vulns.filter((v) => v.severidad === 'CRITICAL').length} | ${r.vulns.filter((v) => v.severidad === 'HIGH').length} | ${recomendar(r)} |`,
    ),
    '',
    `**Total:** ${total('CRITICAL')} críticas y ${total('HIGH')} altas con corrección disponible.`,
    '',
  ];
  const detalle = resultados.filter((r) => r.vulns?.length);
  if (detalle.length) {
    md.push('## Detalle', '');
    for (const r of detalle) {
      md.push(`### ${r.imagen}`, '', '| CVE | Severidad | Paquete | Instalada | Corregida en | Ubicación |', '|---|---|---|---|---|---|');
      for (const v of r.vulns.slice(0, 40)) md.push(`| ${v.id} | ${v.severidad} | ${v.paquete} | ${v.instalada} | ${v.corregida} | ${v.objetivo.replace(/\|/g, '/')} |`);
      if (r.vulns.length > 40) md.push(`| … | | | | | ${r.vulns.length - 40} más en ${r.imagen.replace(/[/:]/g, '_')}.json |`);
      md.push('');
    }
  }
  md.push(
    '## Interpretación',
    '',
    'Las imágenes propias (gateway, servicios, consumidor web, respaldos, proxy de Keycloak) parten de `node:22-alpine`; sus dependencias de npm se auditan además con `npm run auditar`. Las imágenes oficiales (PostgreSQL, Keycloak, ClamAV, Wazuh) se corrigen subiendo su etiqueta en docker-compose.yml cuando el proveedor publica una versión corregida. Una vulnerabilidad sin corrección publicada se registra y se revisa en el siguiente análisis semanal.',
    '',
  );
  const informe = path.join(SALIDA, 'informe-trivy.md');
  fs.writeFileSync(informe, md.join('\n'));
  console.log(`\nCríticas ${total('CRITICAL')} · altas ${total('HIGH')} · informe: ${path.relative(path.join(RAIZ, '..'), informe)}`);
  if (total('CRITICAL') > 0) process.exitCode = 1;
}

try {
  main();
} catch (e) {
  console.error(`Error: ${e.message}`);
  process.exit(1);
}
