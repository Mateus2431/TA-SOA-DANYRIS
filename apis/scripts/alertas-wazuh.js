#!/usr/bin/env node
/**
 * npm run wazuh:alertas [-- --horas 24]
 *
 * Monitoreo y registro de eventos (apartado 7.6.4, Tabla 43): consulta en el indexador de Wazuh las alertas
 * de las reglas DANYRIS (100100-100199) de las últimas horas y las analiza: cuántas hubo por regla, desde
 * qué IP y para qué cuenta, qué prueba de la Tabla 43 cubren y qué respuesta corresponde a cada una.
 *
 * Deja en otras/evidencias/wazuh/: informe-alertas.md y alertas.json (las alertas tal como las guardó Wazuh).
 * Requiere el perfil "monitoreo" levantado (docker compose --profile monitoreo up -d).
 */
require('./lib/ca').confiarEnCaDelLaboratorio();
const fs = require('fs');
const path = require('path');
const { RAIZ } = require('./lib/ca');

const HORAS = Number(process.argv[process.argv.indexOf('--horas') + 1]) || 24;
const URL_INDEXADOR = (process.env.WAZUH_INDEXER_URL || 'https://localhost:9200').replace(/\/+$/, '');
const SALIDA = path.join(RAIZ, '..', 'otras', 'evidencias', 'wazuh');

/** Interpretación y respuesta esperada por regla (procedimiento de gestión de incidentes, control 5.26). */
const ANALISIS = {
  100101: ['Solicitud a la API sin token válido.', 'Aislada: normal (sesión vencida). Repetida: revisar el origen.'],
  100102: ['Un usuario intentó una operación que su rol no permite.', 'Revisar con el responsable del área si fue un error de uso.'],
  100103: ['Se alcanzó el límite de 100 solicitudes por minuto.', 'El gateway ya respondió 429; revisar si el cliente tiene un bucle.'],
  100104: ['Muchas solicitudes sin token válido desde la misma IP: posible uso de tokens robados o vencidos.', 'Bloquear la IP en el firewall si persiste y revisar sesiones en Keycloak.'],
  100105: ['Intentos repetidos de un mismo usuario contra recursos no autorizados (posible escalamiento).', 'Suspender la cuenta (isActive=false) y revisar el historial del usuario.'],
  100106: ['Ráfaga sostenida contra la API (posible denegación de servicio).', 'Bloquear la IP de origen; el límite por usuario contiene el impacto.'],
  100107: ['Se intentó descargar un adjunto cuyo SHA-512 ya no coincide.', 'Incidente de integridad: restaurar el archivo desde el respaldo y revisar el acceso al volumen.'],
  100108: ['Un servicio respondió con error 5xx.', 'Revisar la disponibilidad del servicio indicado.'],
  100111: ['Se rechazó un adjunto con malware (análisis de ClamAV).', 'Contactar al usuario: su equipo puede estar infectado; el archivo no se guardó.'],
  100112: ['Un adjunto fue modificado fuera de la aplicación.', 'Incidente de integridad: ver 100107.'],
  100113: ['El antivirus no respondió: las cargas se rechazan (fallo seguro).', 'Revisar el contenedor clamav (memoria, actualización de firmas).'],
  100121: ['Inicio de sesión correcto.', 'Informativo (trazabilidad, control 8.15).'],
  100122: ['Inicio de sesión fallido.', 'Aislado: normal. Ver 100123 si se repite.'],
  100123: ['Cinco o más inicios fallidos en dos minutos desde la misma IP: fuerza bruta.', 'Keycloak bloquea la cuenta; bloquear la IP si continúa y avisar al titular.'],
  100124: ['Se sigue intentando con una cuenta ya bloqueada.', 'Confirmar con el titular y forzar el cambio de contraseña.'],
  100125: ['Keycloak bloqueó temporalmente una cuenta por intentos fallidos.', 'Verificar con el titular antes de desbloquearla.'],
  100126: ['Inicio fallido en el realm de administración.', 'Revisar: solo los administradores usan ese realm, desde 127.0.0.1:8444.'],
  100127: ['Cambio administrativo en Keycloak (usuarios, roles, clientes).', 'Contrastar con una solicitud de cambio aprobada (control 8.32).'],
  100131: ['Intento de borrar o modificar el historial de auditoría: la base lo rechazó.', 'Incidente: identificar quién usó la cuenta administradora (control 5.18).'],
  100132: ['El historial se vació por el reinicio de la demostración.', 'Solo admisible en el laboratorio.'],
  100133: ['Intento de desactivar la protección del historial de auditoría.', 'Incidente grave: revisar de inmediato la cuenta administradora de la base.'],
  100141: ['Acceso a la administración de Keycloak por el puerto público (bloqueado con 403).', 'Aislado: informativo. Ver 100142 si se repite.'],
  100142: ['Reconocimiento repetido de la consola de administración.', 'Bloquear la IP de origen en el firewall.'],
};

/** Pruebas de la Tabla 43 (y del plan) que cubre cada grupo de reglas. */
const ESCENARIOS = [
  ['Intentos fallidos de inicio de sesión → alerta en Wazuh', ['100122', '100123', '100124', '100125']],
  ['Ráfaga de solicitudes → 429 y alerta', ['100103', '100106']],
  ['Archivo de prueba EICAR → rechazado y registrado', ['100111']],
  ['Borrar un registro de auditoría con la cuenta administradora → denegado y registrado', ['100131', '100133']],
  ['Consola de Keycloak desde la red de usuarios → bloqueada y registrada', ['100141', '100142']],
  ['Tokens inválidos o robados → alerta', ['100101', '100104']],
  ['Intento de escalar privilegios → alerta', ['100102', '100105']],
];

function credenciales() {
  const archivo = path.join(RAIZ, 'secretos', 'wazuh', 'wazuh.env');
  if (!fs.existsSync(archivo)) throw new Error('Falta secretos/wazuh/wazuh.env: ejecute npm run preparar.');
  const env = Object.fromEntries(
    fs.readFileSync(archivo, 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
  );
  return `Basic ${Buffer.from(`${env.INDEXER_USERNAME}:${env.INDEXER_PASSWORD}`).toString('base64')}`;
}

async function buscar(auth) {
  const consulta = {
    size: 500,
    sort: [{ timestamp: { order: 'desc' } }],
    query: { bool: { filter: [{ range: { timestamp: { gte: `now-${HORAS}h` } } }, { prefix: { 'rule.id': '1001' } }] } },
    aggs: { reglas: { terms: { field: 'rule.id', size: 60 } } },
  };
  const r = await fetch(`${URL_INDEXADOR}/wazuh-alerts-*/_search`, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify(consulta),
  });
  if (r.status === 404) return { hits: { hits: [] }, aggregations: { reglas: { buckets: [] } } };
  if (!r.ok) throw new Error(`El indexador respondió ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

async function main() {
  const auth = credenciales();
  const datos = await buscar(auth);
  const alertas = datos.hits.hits.map((h) => h._source);
  fs.mkdirSync(SALIDA, { recursive: true });
  fs.writeFileSync(path.join(SALIDA, 'alertas.json'), JSON.stringify(alertas, null, 2));

  const porRegla = {};
  for (const a of alertas) {
    const id = a.rule.id;
    const r = (porRegla[id] ??= { id, nivel: a.rule.level, descripcion: a.rule.description, total: 0, ips: new Set(), cuentas: new Set(), primera: a.timestamp, ultima: a.timestamp, mitre: a.rule.mitre?.id?.join(', ') ?? '' });
    r.total++;
    const ip = a.data?.ip ?? a.data?.srcip ?? a.srcip;
    if (ip) r.ips.add(ip);
    const cuenta = a.data?.dstuser ?? a.data?.usuarioId ?? a.data?.user;
    if (cuenta) r.cuentas.add(cuenta);
    if (a.timestamp < r.primera) r.primera = a.timestamp;
  }
  // El total real por regla viene de la agregación (las alertas listadas se limitan a 500)
  for (const b of datos.aggregations?.reglas?.buckets ?? []) if (porRegla[b.key]) porRegla[b.key].total = b.doc_count;
  const reglas = Object.values(porRegla).sort((a, b) => b.nivel - a.nivel || a.id.localeCompare(b.id));

  const hora = (t) => new Date(t).toLocaleString('es-PE', { timeZone: 'America/Lima' });
  const fecha = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
  const md = [
    '# Monitoreo y registro de eventos — alertas de Wazuh',
    '',
    `Ejecución: ${fecha} (hora de Lima) · últimas ${HORAS} h · índice wazuh-alerts-* · \`npm run wazuh:alertas\``,
    '',
    'Controles 8.15 (registro), 8.16 (monitoreo) y 5.25-5.26 (evaluación y respuesta a incidentes) · apartado 7.6.4 del plan.',
    'Fuentes: registro de accesos del gateway, eventos de seguridad del servicio de tickets, eventos de Keycloak, proxy público de Keycloak y registro de PostgreSQL de tickets (reglas en apis/monitoreo/wazuh/danyris_rules.xml).',
    '',
    '## Cobertura de las pruebas de la Tabla 43',
    '',
    '| Prueba | Reglas | Alertas | ¿Detectada? |',
    '|---|---|---|---|',
    ...ESCENARIOS.map(([nombre, ids]) => {
      const n = ids.reduce((s, id) => s + (porRegla[id]?.total ?? 0), 0);
      return `| ${nombre} | ${ids.join(', ')} | ${n} | ${n > 0 ? 'Sí' : 'No (ejecute npm run wazuh:simular)'} |`;
    }),
    '',
    '## Alertas por regla',
    '',
    '| Regla | Nivel | Descripción (última) | Alertas | Origen (IP) | Cuentas | MITRE ATT&CK | Primera / última |',
    '|---|---|---|---|---|---|---|---|',
    ...reglas.map((r) => `| ${r.id} | ${r.nivel} | ${r.descripcion.replace(/\|/g, '/')} | ${r.total} | ${[...r.ips].slice(0, 3).join(', ') || '—'} | ${[...r.cuentas].slice(0, 3).join(', ') || '—'} | ${r.mitre || '—'} | ${hora(r.primera)} / ${hora(r.ultima)} |`),
    '',
    '## Análisis y respuesta',
    '',
    '| Regla | Qué significa | Respuesta |',
    '|---|---|---|',
    ...reglas.map((r) => `| ${r.id} | ${ANALISIS[r.id]?.[0] ?? '—'} | ${ANALISIS[r.id]?.[1] ?? '—'} |`),
    '',
    '## Conclusión',
    '',
  ];
  const cubiertas = ESCENARIOS.filter(([, ids]) => ids.some((id) => porRegla[id]));
  md.push(
    `Wazuh generó ${alertas.length >= 500 ? 'más de 500' : alertas.length} alertas de las reglas DANYRIS y detectó ${cubiertas.length} de ${ESCENARIOS.length} escenarios de prueba. ` +
      (reglas.some((r) => r.nivel >= 12)
        ? 'Hay alertas de nivel 12 o superior (malware, integridad o manipulación de la auditoría), que según el procedimiento de incidentes se atienden de inmediato.'
        : 'No hay alertas de nivel 12 o superior.'),
    '',
    'Captura sugerida: Wazuh dashboard (https://localhost:5601) → Threat Hunting → Events, filtro `rule.groups: danyris`.',
    '',
  );
  const informe = path.join(SALIDA, 'informe-alertas.md');
  fs.writeFileSync(informe, md.join('\n'));
  console.log(`${alertas.length} alertas DANYRIS · ${cubiertas.length}/${ESCENARIOS.length} escenarios detectados · informe: ${path.relative(path.join(RAIZ, '..'), informe)}`);
  if (cubiertas.length < ESCENARIOS.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`Error: ${e.cause?.code === 'ECONNREFUSED' ? 'el indexador de Wazuh no responde en ' + URL_INDEXADOR + ' (docker compose --profile monitoreo up -d)' : e.message}`);
  process.exit(1);
});
