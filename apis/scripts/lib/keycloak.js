/**
 * Utilidades de laboratorio para Keycloak (las usan los scripts de pruebas y npm run totp).
 * Solo para el entorno local con datos ficticios.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const { secretoLocal } = require('./ca');

const RAIZ = path.resolve(__dirname, '..', '..');
const CONFIG = {
  url: (process.env.KEYCLOAK_URL || 'https://localhost:8443').replace(/\/+$/, ''),
  // Administración: en Docker solo por https://localhost:8444 (el 8443 público la bloquea); en el
  // entorno local (npm run start:local) Keycloak no tiene proxy y se administra por el mismo 8443.
  adminUrl: (process.env.KEYCLOAK_ADMIN_URL || '').replace(/\/+$/, ''),
  realm: process.env.KEYCLOAK_REALM || 'danyris',
  admin: process.env.KEYCLOAK_ADMIN || 'admin',
  // Contraseña del administrador generada por npm run preparar (secreto de Docker del contenedor keycloak).
  adminPassword: process.env.KEYCLOAK_ADMIN_PASSWORD || secretoLocal('keycloak-admin') || '',
  passwordDemo: process.env.DEMO_PASSWORD || 'Lurin-Soporte-2026',
};

/** Usuarios del realm importado (apis/keycloak/realm-danyris.json). */
function realm() {
  return JSON.parse(fs.readFileSync(path.join(RAIZ, 'keycloak', 'realm-danyris.json'), 'utf8'));
}

/** Secreto TOTP de laboratorio de la cuenta demo (tal como lo guarda Keycloak). */
function secretoTotp(correo) {
  const u = realm().users.find((x) => x.email === correo);
  const otp = u && u.credentials && u.credentials.find((c) => c.type === 'otp');
  if (!otp) throw new Error(`La cuenta ${correo} no existe en el realm de laboratorio.`);
  return JSON.parse(otp.secretData).value;
}

/** Código TOTP (RFC 6238: HMAC-SHA1, 6 dígitos, 30 s), igual que una aplicación autenticadora. */
function totp(secreto, instante = Date.now()) {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(Math.floor(instante / 30000)));
  const h = crypto.createHmac('sha1', Buffer.from(secreto, 'utf8')).update(contador).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

/** Base32 (RFC 4648) del secreto, para registrarlo en Google/Microsoft Authenticator. */
function base32(texto) {
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const b of Buffer.from(texto, 'utf8')) bits += b.toString(2).padStart(8, '0');
  let salida = '';
  for (let i = 0; i < bits.length; i += 5) salida += alfabeto[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return salida;
}

const formulario = (o) => new URLSearchParams(o).toString();

/** URL de administración: KEYCLOAK_ADMIN_URL o, si no está, la primera que responde (8444 y luego 8443). */
async function urlAdmin() {
  if (CONFIG.adminUrl) return CONFIG.adminUrl;
  for (const candidata of ['https://localhost:8444', CONFIG.url]) {
    try {
      const r = await fetch(`${candidata}/realms/master/.well-known/openid-configuration`, { signal: AbortSignal.timeout(3000) });
      if (r.ok) return (CONFIG.adminUrl = candidata);
    } catch {
      /* siguiente */
    }
  }
  return (CONFIG.adminUrl = CONFIG.url);
}

async function tokenAdmin() {
  const base = await urlAdmin();
  const r = await fetch(`${base}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formulario({ grant_type: 'password', client_id: 'admin-cli', username: CONFIG.admin, password: CONFIG.adminPassword }),
  });
  if (!r.ok) throw new Error(`No se pudo autenticar como administrador de Keycloak en ${base} (${r.status}).`);
  return (await r.json()).access_token;
}

async function admin(ruta, init = {}) {
  const t = await tokenAdmin();
  return fetch(`${await urlAdmin()}/admin/realms/${CONFIG.realm}${ruta}`, {
    ...init,
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
}

/**
 * Cliente TEMPORAL para pruebas automatizadas. El realm no tiene ningún cliente con el flujo de contraseña
 * directa (está prohibido por el plan de seguridad); este se crea solo mientras corren las pruebas, con los
 * mismos mapeadores que danyris-web, y se elimina al terminar.
 */
async function conClienteDePruebas(fn) {
  const clientId = `pruebas-automatizadas-${Date.now()}`;
  const mapeadores = realm().clients.find((c) => c.clientId === 'danyris-web').protocolMappers;
  const r = await admin('/clients', {
    method: 'POST',
    body: JSON.stringify({
      clientId,
      name: 'Cliente temporal de pruebas (se elimina al terminar)',
      publicClient: true,
      directAccessGrantsEnabled: true,
      standardFlowEnabled: false,
      protocolMappers: mapeadores,
    }),
  });
  if (r.status !== 201) throw new Error(`No se pudo crear el cliente temporal (${r.status}).`);
  const id = r.headers.get('location').split('/').pop();
  try {
    return await fn(clientId);
  } finally {
    await admin(`/clients/${id}`, { method: 'DELETE' });
  }
}

// Códigos TOTP ya usados (Keycloak no acepta el mismo código dos veces): se recuerdan entre ejecuciones
// de los scripts para no repetirlo si se lanzan dos pruebas seguidas dentro de la misma ventana de 30 s.
const ARCHIVO_USADOS = path.join(require('os').tmpdir(), 'danyris-totp-usados.json');
const usados = {
  get(correo) {
    try {
      return JSON.parse(fs.readFileSync(ARCHIVO_USADOS, 'utf8'))[correo];
    } catch {
      return undefined;
    }
  },
  set(correo, codigo) {
    let todos = {};
    try {
      todos = JSON.parse(fs.readFileSync(ARCHIVO_USADOS, 'utf8'));
    } catch {
      /* primera vez */
    }
    todos[correo] = codigo;
    fs.writeFileSync(ARCHIVO_USADOS, JSON.stringify(todos));
  },
};
/**
 * Solicita un token con contraseña (+ TOTP si se indica) usando el cliente temporal.
 * Keycloak no acepta dos veces el mismo código TOTP: si ya se usó, espera al siguiente periodo de 30 s.
 */
async function token(clientId, correo, { password = CONFIG.passwordDemo, conTotp = true } = {}) {
  const cuerpo = { grant_type: 'password', client_id: clientId, username: correo, password, scope: 'openid' };
  if (conTotp) {
    let codigo = totp(secretoTotp(correo));
    if (usados.get(correo) === codigo) {
      await new Promise((ok) => setTimeout(ok, 30000 - (Date.now() % 30000) + 300));
      codigo = totp(secretoTotp(correo));
    }
    usados.set(correo, codigo);
    cuerpo.totp = codigo;
  }
  const r = await fetch(`${CONFIG.url}/realms/${CONFIG.realm}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formulario(cuerpo),
  });
  return { status: r.status, cuerpo: await r.json().catch(() => ({})) };
}

async function idUsuario(correo) {
  const r = await admin(`/users?email=${encodeURIComponent(correo)}&exact=true`);
  const lista = await r.json();
  return lista[0] && lista[0].id;
}

module.exports = { CONFIG, RAIZ, realm, secretoTotp, totp, base32, admin, urlAdmin, conClienteDePruebas, token, idUsuario };
