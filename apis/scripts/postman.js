#!/usr/bin/env node
/**
 * Pruebas de endpoints e integración con Newman sobre el API Gateway en ejecución.
 *   npm run test:postman
 * 1. Obtiene de Keycloak los tokens de las cuentas demo (contraseña + TOTP) con un cliente temporal.
 * 2. Ejecuta la colección con esos tokens como variables de entorno.
 * 3. Deja el reporte en tests/postman/reporte-newman.html.
 */
require('./lib/ca').confiarEnCaDelLaboratorio();
const path = require('path');
const fs = require('fs');
const newman = require('newman');
const kc = require('./lib/keycloak');

const DIR = path.join(kc.RAIZ, 'tests', 'postman');
const CUENTAS = {
  tokenSolicitante: 'caja@andina.test',
  tokenAgente: 'ti@andina.test',
  tokenAdmin: 'admin@andina.test',
  tokenOtraEmpresa: 'admin@clinica-santarosa.test',
  tokenSuperAdmin: 'superadmin@danyris.test',
};

async function main() {
  const entorno = JSON.parse(fs.readFileSync(path.join(DIR, 'local.postman_environment.json'), 'utf8'));
  const gateway = process.env.GATEWAY_URL ? process.env.GATEWAY_URL.replace(/\/api\/v1\/?$/, '') : null;
  if (gateway) {
    for (const v of entorno.values) {
      if (v.key === 'gatewayUrl') v.value = gateway;
      if (v.key === 'baseUrl') v.value = `${gateway}/api/v1`;
    }
  }
  await kc.admin('/attack-detection/brute-force/users', { method: 'DELETE' });
  await kc.conClienteDePruebas(async (cliente) => {
    for (const [variable, correo] of Object.entries(CUENTAS)) {
      const r = await kc.token(cliente, correo);
      if (r.status !== 200) throw new Error(`Keycloak no emitió el token de ${correo}: ${r.status} ${JSON.stringify(r.cuerpo)}`);
      entorno.values.push({ key: variable, value: r.cuerpo.access_token, enabled: true });
      console.log(`  token de ${correo} obtenido`);
    }
  });
  await new Promise((ok, falla) =>
    newman.run(
      {
        collection: path.join(DIR, 'danyris-api-v1.postman_collection.json'),
        environment: entorno,
        workingDir: kc.RAIZ,
        reporters: ['cli', 'htmlextra'],
        // El informe no incluye la cabecera Authorization: los tokens no quedan escritos en disco (7.11.3).
        reporter: { htmlextra: { export: path.join(DIR, 'reporte-newman.html'), title: 'Danyris API v1 — pruebas de endpoints e integración', skipHeaders: 'Authorization' } },
        insecure: process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0',
        sslExtraCaCerts: process.env.NODE_EXTRA_CA_CERTS,
      },
      (err, resumen) => {
        if (err) return falla(err);
        const fallas = resumen.run.failures.length;
        if (fallas) process.exitCode = 1;
        ok();
      },
    ),
  );
}

main().catch((e) => {
  console.error(`\nError: ${e.message}${e.cause ? ` (${e.cause.code ?? e.cause.message})` : ""}`);
  process.exit(1);
});
