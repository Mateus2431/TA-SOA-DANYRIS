#!/usr/bin/env node
/**
 * npm run wazuh:simular
 *
 * Genera, sobre el sistema levantado con Docker (perfil "monitoreo" activo), los eventos de seguridad de las
 * pruebas de la Tabla 43 para comprobar que Wazuh los detecta y alerta. SOLO LABORATORIO (datos ficticios):
 *   1. Fuerza bruta: 6 contraseñas erróneas en Keycloak            → reglas 100122, 100123, 100124/100125
 *   2. Tokens inválidos: 12 solicitudes con un token falso          → 100101, 100104
 *   3. Escalamiento: 6 operaciones de administración con un usuario → 100102, 100105
 *   4. Consola de Keycloak por el puerto público (6 intentos)       → 100141, 100142
 *   5. Adjunto con el archivo de prueba EICAR                       → 100111
 *   6. Borrar/modificar el historial con la cuenta postgres e
 *      intentar desactivar su protección (en una transacción que se revierte) → 100131, 100133
 *   7. Ráfaga de 130 solicitudes en un minuto (límite 100/min)      → 100103, 100106
 * Al terminar, la cuenta bloqueada en (1) se desbloquea. Después: npm run wazuh:alertas
 */
require('./lib/ca').confiarEnCaDelLaboratorio();
const fs = require('fs');
const { Client } = require('pg');
const kc = require('./lib/keycloak');
const { CA, secretoLocal } = require('./lib/ca');
const { docxEicar } = require('./lib/eicar');

const GATEWAY = (process.env.GATEWAY_URL || 'https://localhost:3443').replace(/\/+$/, '');
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const paso = (n, texto) => console.log(`\n${n}. ${texto}`);

async function main() {
  console.log(`Keycloak ${kc.CONFIG.url} · Gateway ${GATEWAY}`);
  await kc.admin('/attack-detection/brute-force/users', { method: 'DELETE' });

  await kc.conClienteDePruebas(async (cliente) => {
    paso(1, 'Fuerza bruta contra Keycloak (almacen@andina.test, 6 contraseñas erróneas)');
    const victima = 'almacen@andina.test';
    for (let i = 0; i < 6; i++) {
      const r = await kc.token(cliente, victima, { password: `ClaveErronea-${i}-2026`, conTotp: false });
      process.stdout.write(` ${r.status}`);
      await esperar(1100);
    }
    const id = await kc.idUsuario(victima);
    const estado = await (await kc.admin(`/attack-detection/brute-force/users/${id}`)).json();
    console.log(`\n   cuenta bloqueada temporalmente: ${estado.disabled} (fallos: ${estado.numFailures})`);

    paso(2, 'Solicitudes a la API con un token falso (12)');
    const falso = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4In0.firma-invalida';
    for (let i = 0; i < 12; i++) process.stdout.write(` ${(await fetch(`${GATEWAY}/api/v1/tickets`, { headers: { Authorization: `Bearer ${falso}` } })).status}`);

    const t = await kc.token(cliente, 'caja@andina.test');
    if (t.status !== 200) throw new Error(`No se pudo iniciar sesión con la cuenta de prueba (${t.status}).`);
    const auth = { Authorization: `Bearer ${t.cuerpo.access_token}` };

    paso(3, 'Operaciones de administración con un usuario sin privilegios (6 altas de usuario)');
    for (let i = 0; i < 6; i++) {
      const r = await fetch(`${GATEWAY}/api/v1/usuarios`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{}' });
      process.stdout.write(` ${r.status}`);
    }

    paso(4, 'Consola de administración de Keycloak por el puerto público (6 intentos)');
    for (const ruta of ['/admin/', '/admin/master/console/', '/admin/realms/danyris/users', '/realms/master/protocol/openid-connect/token', '/%61dmin/', '/admin/realms']) {
      process.stdout.write(` ${(await fetch(`${kc.CONFIG.url}${ruta}`, { redirect: 'manual' })).status}`);
    }

    paso(5, 'Adjunto con el archivo de prueba antimalware EICAR (dentro de un .docx)');
    const lista = await (await fetch(`${GATEWAY}/api/v1/tickets?limit=5`, { headers: auth })).json();
    const ticket = lista.data?.find((x) => x.status !== 'completado');
    if (ticket) {
      const form = new FormData();
      form.append('archivos', new Blob([docxEicar()]), 'informe-simulacion.docx');
      const r = await fetch(`${GATEWAY}/api/v1/tickets/${ticket.id}/adjuntos`, { method: 'POST', headers: auth, body: form });
      console.log(`   ticket ${ticket.id} → ${r.status} ${(await r.json()).type ?? ''}`);
    } else console.log('   (la cuenta no tiene tickets abiertos: se omite)');

    paso(6, 'Historial de auditoría con la cuenta administradora de PostgreSQL');
    const db = new Client({
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_TICKETS_PORT || 5433),
      user: 'postgres',
      password: process.env.DB_ADMIN_PASSWORD || secretoLocal('postgres-tickets'),
      database: 'tickets_db',
      ssl: { ca: fs.readFileSync(CA, 'utf8'), rejectUnauthorized: true },
    });
    await db.connect();
    for (const sql of ['DELETE FROM ticket_history WHERE id = (SELECT min(id) FROM ticket_history)', "UPDATE ticket_history SET mensaje = 'alterado' WHERE id = (SELECT max(id) FROM ticket_history)"]) {
      await db.query(sql).then(
        () => console.log(`   ACEPTADO: ${sql}`),
        (e) => console.log(`   denegado: ${e.message}`),
      );
    }
    // Intento de desactivar la protección: queda en el registro (log_statement=ddl) y se revierte.
    await db.query('BEGIN');
    await db.query('ALTER TABLE ticket_history DISABLE TRIGGER historial_inmutable');
    await db.query('ROLLBACK');
    console.log('   ALTER TABLE … DISABLE TRIGGER registrado y revertido (ROLLBACK)');
    await db.end();

    paso(7, 'Ráfaga de 130 solicitudes en un minuto (límite: 100 por usuario y minuto)');
    const estados = {};
    for (let lote = 0; lote < 13; lote++) {
      const r = await Promise.all(Array.from({ length: 10 }, () => fetch(`${GATEWAY}/api/v1/notificaciones`, { headers: auth }).then((x) => x.status)));
      for (const s of r) estados[s] = (estados[s] ?? 0) + 1;
    }
    console.log(`   respuestas: ${Object.entries(estados).map(([s, n]) => `${s} × ${n}`).join(', ')}`);

    await kc.admin(`/attack-detection/brute-force/users/${id}`, { method: 'DELETE' });
    console.log('\nCuenta de prueba desbloqueada. Espere ~1 minuto (Wazuh lee los registros cada pocos segundos) y ejecute: npm run wazuh:alertas');
  });
}

main().catch((e) => {
  console.error(`\nError: ${e.message}`);
  process.exit(1);
});
