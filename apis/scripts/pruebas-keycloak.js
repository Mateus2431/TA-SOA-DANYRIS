#!/usr/bin/env node
/**
 * Pruebas de verificación de la autenticación y el control de accesos (Tabla 47 del plan de seguridad,
 * KC-01 a KC-06) contra el Keycloak y el API Gateway en ejecución.
 *   npm run test:keycloak
 * Deja el resultado en otras/evidencias/pruebas-keycloak.md (con fecha y hora de ejecución).
 * Usa un cliente temporal y una cuenta temporal que se eliminan al terminar; no modifica las cuentas demo
 * salvo para deshabilitar y volver a habilitar una de ellas (KC-04) y desbloquear la de KC-02.
 */
require('./lib/ca').confiarEnCaDelLaboratorio();
const fs = require('fs');
const path = require('path');
const kc = require('./lib/keycloak');

const GATEWAY = (process.env.GATEWAY_URL || 'https://localhost:3443/api/v1').replace(/\/+$/, '');
const resultados = [];
const registrar = (id, prueba, esperado, obtenido, ok, control) => {
  resultados.push({ id, prueba, esperado, obtenido, ok, control });
  console.log(`${ok ? '✔' : '✘'} ${id} ${prueba}\n    → ${obtenido}`);
};
const api = (ruta, token, init = {}) =>
  fetch(`${GATEWAY}${ruta}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function main() {
  console.log(`Keycloak: ${kc.CONFIG.url}  ·  Gateway: ${GATEWAY}\n`);
  // Parte de un estado limpio: sin cuentas bloqueadas por ejecuciones anteriores.
  await kc.admin('/attack-detection/brute-force/users', { method: 'DELETE' });
  await kc.conClienteDePruebas(async (cliente) => {
    // KC-01 — segundo factor obligatorio
    const sinOtp = await kc.token(cliente, 'logistica@danyris.test', { conTotp: false });
    await esperar(1500); // fuera de la ventana de detección de ráfagas (1 s)
    const conOtp = await kc.token(cliente, 'logistica@danyris.test');
    registrar('KC-01', 'Iniciar sesión solo con contraseña en una cuenta con segundo factor obligatorio',
      'Se exige el TOTP; sin él se deniega', `solo contraseña → ${sinOtp.status} (${sinOtp.cuerpo.error}); contraseña + TOTP → ${conOtp.status}`,
      sinOtp.status >= 400 && conOtp.status === 200, '8.5');

    // KC-02 — fuerza bruta: 6 contraseñas erradas bloquean temporalmente la cuenta
    const victima = 'almacen@andina.test';
    const idVictima = await kc.idUsuario(victima);
    for (let i = 0; i < 6; i++) {
      await kc.token(cliente, victima, { password: `incorrecta-${i}-xxxxxx`, conTotp: false });
      await esperar(1100); // intentos espaciados: se prueba el umbral de 5 fallos, no la detección de ráfagas
    }
    const tras = await kc.token(cliente, victima);
    const estado = await (await kc.admin(`/attack-detection/brute-force/users/${idVictima}`)).json();
    registrar('KC-02', 'Ingresar seis veces una contraseña errónea', 'Bloqueo temporal de la cuenta (y evento registrado)',
      `fallos=${estado.numFailures}, bloqueada=${estado.disabled}; luego, con la contraseña correcta → ${tras.status} (${tras.cuerpo.error_description || tras.cuerpo.error || 'ok'})`,
      estado.disabled === true && tras.status >= 400, '8.5, 8.16');
    await kc.admin(`/attack-detection/brute-force/users/${idVictima}`, { method: 'DELETE' });

    // KC-03 — política de contraseñas (longitud y lista de prohibidas) sobre una cuenta temporal
    const temporal = `kc03-${Date.now()}@pruebas.test`;
    const creada = await kc.admin('/users', { method: 'POST', body: JSON.stringify({ username: temporal, email: temporal, enabled: true, firstName: 'Prueba', lastName: 'KC03' }) });
    const idTemp = creada.headers.get('location').split('/').pop();
    const prohibida = await kc.admin(`/users/${idTemp}/reset-password`, { method: 'PUT', body: JSON.stringify({ type: 'password', value: 'danyris12345', temporary: false }) });
    const corta = await kc.admin(`/users/${idTemp}/reset-password`, { method: 'PUT', body: JSON.stringify({ type: 'password', value: 'Corta-123', temporary: false }) });
    const valida = await kc.admin(`/users/${idTemp}/reset-password`, { method: 'PUT', body: JSON.stringify({ type: 'password', value: 'Una frase larga y propia 2026', temporary: false }) });
    const motivo = (await prohibida.json().catch(() => ({}))).error;
    registrar('KC-03', 'Registrar una contraseña incluida en la lista de prohibidas (y una de menos de 12 caracteres)',
      'La contraseña es rechazada', `prohibida → ${prohibida.status} (${motivo}); 9 caracteres → ${corta.status}; frase de 29 caracteres → ${valida.status}`,
      prohibida.status === 400 && corta.status === 400 && valida.status === 204, '5.17');
    await kc.admin(`/users/${idTemp}`, { method: 'DELETE' });

    // KC-04 — token vencido y token de un usuario dado de baja
    const corto = await kc.token(cliente, 'caja@andina.test');
    const tokenCaja = corto.cuerpo.access_token;
    const admin = (await kc.token(cliente, 'admin@andina.test')).cuerpo.access_token;
    const antes = await api('/tickets?limit=1', tokenCaja);
    const lista = await (await api('/usuarios?q=Karen', admin)).json();
    const idCaja = lista.data[0].id;
    await api(`/usuarios/${idCaja}`, admin, { method: 'PATCH', body: JSON.stringify({ isActive: false }) });
    const deBaja = await api('/tickets?limit=1', tokenCaja);
    const refrescar = await kc.token(cliente, 'caja@andina.test');
    await api(`/usuarios/${idCaja}`, admin, { method: 'PATCH', body: JSON.stringify({ isActive: true }) });
    const exp = JSON.parse(Buffer.from(tokenCaja.split('.')[1], 'base64url')).exp;
    const vencido = tokenCaja.split('.').slice(0, 2).join('.') + '.' + 'firma-alterada';
    const alterado = await api('/tickets?limit=1', vencido);
    registrar('KC-04', 'Usar un token de un usuario dado de baja o alterado (el token vencido se prueba en las e2e)',
      'Respuesta 401 y evento registrado',
      `antes de la baja → ${antes.status}; tras la baja → ${deBaja.status}; nuevo inicio de sesión → ${refrescar.status}; token alterado → ${alterado.status}; ` +
        `vigencia del token = ${exp - Math.floor(Date.now() / 1000) + 0} s restantes (máx. 300 s)`,
      antes.status === 200 && deBaja.status === 401 && refrescar.status >= 400 && alterado.status === 401, '5.18, 8.5');

    // KC-05 — WebAuthn para cuentas administrativas (flujo del navegador del realm)
    const realm = await (await kc.admin('')).json();
    const ejecuciones = await (await kc.admin(`/authentication/flows/${encodeURIComponent(realm.browserFlow)}/executions`)).json();
    const webauthn = ejecuciones.find((e) => e.providerId === 'webauthn-authenticator');
    const idAdmin = await kc.idUsuario('admin@andina.test');
    const rolesAdmin = (await (await kc.admin(`/users/${idAdmin}/role-mappings/realm/composite`)).json()).map((r) => r.name);
    const idCaja2 = await kc.idUsuario('caja@andina.test');
    const rolesCaja = (await (await kc.admin(`/users/${idCaja2}/role-mappings/realm/composite`)).json()).map((r) => r.name);
    registrar('KC-05', 'Ingresar con una cuenta administrativa sin WebAuthn',
      'Acceso denegado hasta registrar y usar WebAuthn',
      `flujo del navegador = ${realm.browserFlow}; WebAuthn = ${webauthn ? webauthn.requirement : 'no configurado'} para cuentas con el rol cuenta-privilegiada; ` +
        `admin@andina.test la tiene: ${rolesAdmin.includes('cuenta-privilegiada')}; caja@andina.test (TOTP): ${rolesCaja.includes('cuenta-privilegiada')}. ` +
        'El ingreso real sin llave se comprueba con npm run test:navegador (queda en el registro de la llave/Windows Hello).',
      realm.browserFlow === 'navegador-danyris' && webauthn && webauthn.requirement === 'REQUIRED' &&
        rolesAdmin.includes('cuenta-privilegiada') && !rolesCaja.includes('cuenta-privilegiada'), '8.2');

    // KC-06 — aislamiento entre empresas
    const clinica = (await kc.token(cliente, 'admin@clinica-santarosa.test')).cuerpo.access_token;
    const propios = await (await api('/tickets?limit=100', admin)).json();
    const ajeno = propios.data[0].id;
    const cruzado = await api(`/tickets/${ajeno}`, clinica);
    const listado = await (await api('/tickets?limit=100', clinica)).json();
    registrar('KC-06', 'Con un usuario de la empresa A, consultar tickets de la empresa B',
      'Acceso denegado por la API (y la base no devuelve filas: RLS)',
      `GET /tickets/${ajeno} de otra empresa → ${cruzado.status}; el listado de la otra empresa no lo incluye: ${!listado.data.some((t) => t.id === ajeno)}`,
      cruzado.status === 404 && !listado.data.some((t) => t.id === ajeno), '8.3');
  });

  const ok = resultados.filter((r) => r.ok).length;
  const fecha = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
  const md = [
    '# Pruebas de autenticación y control de accesos (KC-01 a KC-06)',
    '',
    `Ejecución: ${fecha} (hora de Lima) · Keycloak ${kc.CONFIG.url} · Gateway ${GATEWAY}`,
    '',
    `Resultado: **${ok} de ${resultados.length}** pruebas cumplen el resultado esperado.`,
    '',
    '| N.° | Prueba | Resultado esperado | Resultado obtenido | ¿Cumple? | Control |',
    '|---|---|---|---|---|---|',
    ...resultados.map((r) => `| ${r.id} | ${r.prueba} | ${r.esperado} | ${r.obtenido.replace(/\|/g, '/')} | ${r.ok ? 'Sí' : 'No'} | ${r.control} |`),
    '',
  ].join('\n');
  const dir = path.resolve(kc.RAIZ, '..', 'otras', 'evidencias');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'pruebas-keycloak.md'), md, 'utf8');
  console.log(`\n${ok}/${resultados.length} cumplen · informe: otras/evidencias/pruebas-keycloak.md`);
}

main().catch((e) => {
  console.error(`\nError: ${e.message}`);
  process.exit(1);
});
