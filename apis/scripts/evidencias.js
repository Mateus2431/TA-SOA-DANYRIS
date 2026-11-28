#!/usr/bin/env node
/**
 * npm run evidencias — ejecuta en orden las pruebas de integración y de seguridad sobre el sistema levantado
 * con Docker y deja los informes en otras/evidencias/ y tests/postman/:
 *   1. npm run test:postman     → tests/postman/reporte-newman.html
 *   2. npm run test:keycloak    → otras/evidencias/pruebas-keycloak.md                  (8.2 Keycloak)
 *   3. npm run test:seguridad   → otras/evidencias/pruebas-seguridad.md                 (8.3, 8.7, 8.8)
 *   4. npm run auditar          → otras/evidencias/auditoria-dependencias.md            (8.9)
 *   5. npm run nmap             → otras/evidencias/nmap/informe-nmap-actual.md          (8.4, si hay Nmap)
 *   6. npm run wireshark        → otras/evidencias/wireshark/informe-trafico.md         (8.5, si hay tshark)
 *   7. npm run trivy            → otras/evidencias/trivy/informe-trivy.md               (8.9)
 *   8. npm run wazuh:simular + wazuh:alertas → otras/evidencias/wazuh/informe-alertas.md (8.6, perfil monitoreo)
 * Los pasos 5 a 8 se omiten (sin contar como fallo) si la herramienta o el perfil no están disponibles.
 */
const { spawnSync } = require('child_process');
const path = require('path');

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const cwd = path.resolve(__dirname, '..');
const correr = (paso) => spawnSync(npm, ['run', paso], { stdio: 'inherit', cwd, shell: process.platform === 'win32' }).status === 0;
const hay = (cmd, args, rutasWindows = []) =>
  [cmd, ...(process.platform === 'win32' ? rutasWindows : [])].some((c) => spawnSync(c, args, { stdio: 'ignore' }).status === 0);
const indexador = async () => {
  try {
    await fetch('https://localhost:9200', { signal: AbortSignal.timeout(3000) });
    return true;
  } catch (e) {
    return e.cause?.code !== 'ECONNREFUSED' && !/timeout|abort/i.test(String(e.cause?.message ?? e.message));
  }
};

async function main() {
  const pasos = [
    ['test:postman', () => true],
    ['test:keycloak', () => true],
    ['test:seguridad', () => true],
    ['auditar', () => true],
    ['nmap', () => hay('nmap', ['--version'], ['C:\\Program Files (x86)\\Nmap\\nmap.exe', 'C:\\Program Files\\Nmap\\nmap.exe'])],
    ['wireshark', () => hay('tshark', ['--version'], ['C:\\Program Files\\Wireshark\\tshark.exe'])],
    ['trivy', () => hay('docker', ['version'])],
    ['wazuh:simular', indexador],
    ['wazuh:alertas', indexador],
  ];
  const resultados = [];
  for (const [paso, disponible] of pasos) {
    console.log(`\n══════ npm run ${paso} ══════`);
    if (!(await disponible())) {
      console.log('  (omitido: herramienta o perfil "monitoreo" no disponible)');
      resultados.push([paso, null]);
      continue;
    }
    if (paso === 'wazuh:alertas') {
      console.log('  esperando 60 s a que Wazuh procese los eventos…');
      await new Promise((r) => setTimeout(r, 60000));
    }
    resultados.push([paso, correr(paso)]);
  }
  console.log('\nResumen:');
  for (const [paso, ok] of resultados) console.log(`  ${ok === null ? '–' : ok ? '✔' : '✗'} ${paso}`);
  console.log('Informes: otras/evidencias/ y apis/tests/postman/reporte-newman.html');
  process.exit(resultados.every(([, ok]) => ok !== false) ? 0 : 1);
}

main();
