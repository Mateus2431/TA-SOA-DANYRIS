#!/usr/bin/env node
/**
 * Código TOTP (segundo factor) de una cuenta de demostración, para iniciar sesión en Keycloak.
 *   npm run totp -- admin@andina.test
 * También muestra el secreto en Base32 y el enlace otpauth:// para registrarlo en una aplicación
 * autenticadora (Google Authenticator, Microsoft Authenticator…). Solo cuentas ficticias del laboratorio.
 */
require('./lib/ca').confiarEnCaDelLaboratorio();
const { base32, secretoTotp, totp } = require('./lib/keycloak');

const correo = process.argv[2];
if (!correo) {
  console.error('Uso: npm run totp -- <correo>   (ej. npm run totp -- admin@andina.test)');
  process.exit(1);
}
try {
  const secreto = secretoTotp(correo);
  const restantes = 30 - (Math.floor(Date.now() / 1000) % 30);
  console.log(`\n  Código TOTP de ${correo}:  ${totp(secreto)}   (válido ${restantes} s más)\n`);
  const s32 = base32(secreto);
  console.log(`  Secreto Base32 (aplicación autenticadora): ${s32}`);
  console.log(`  otpauth://totp/DANYRIS:${encodeURIComponent(correo)}?secret=${s32}&issuer=DANYRIS&digits=6&period=30\n`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
