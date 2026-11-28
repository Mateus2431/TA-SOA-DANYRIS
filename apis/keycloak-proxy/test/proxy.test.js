'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { crearProxy, esBloqueada } = require('../proxy');

let keycloak, proxy, url;
const recibidas = [];

before(async () => {
  keycloak = http.createServer((req, res) => {
    recibidas.push({ url: req.url, xff: req.headers['x-forwarded-for'], proto: req.headers['x-forwarded-proto'] });
    res.writeHead(200, { 'Content-Type': 'text/plain', Connection: 'keep-alive' });
    res.end(`keycloak ${req.method} ${req.url}`);
  });
  await new Promise((r) => keycloak.listen(0, '127.0.0.1', r));
  proxy = crearProxy({ destino: `http://127.0.0.1:${keycloak.address().port}` });
  await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${proxy.address().port}`;
});

after(() => {
  proxy.close();
  keycloak.close();
});

test('reenvía el inicio de sesión del realm danyris con las cabeceras X-Forwarded-*', async () => {
  const r = await fetch(`${url}/realms/danyris/protocol/openid-connect/auth?client_id=danyris-web`);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /openid-connect\/auth\?client_id=danyris-web/);
  const ultima = recibidas.at(-1);
  assert.equal(ultima.xff, '127.0.0.1');
  assert.equal(ultima.proto, 'http');
  assert.equal((await fetch(`${url}/resources/x/login/estilo.css`)).status, 200);
});

test('bloquea la consola y la API de administración y el realm master (403)', async () => {
  const previas = recibidas.length;
  for (const ruta of ['/admin', '/admin/', '/admin/master/console/', '/admin/realms/danyris/users', '/realms/master/protocol/openid-connect/token', '/metrics', '/health/ready']) {
    const r = await fetch(url + ruta);
    assert.equal(r.status, 403, ruta);
  }
  assert.equal(recibidas.length, previas, 'ninguna llegó a Keycloak');
});

test('no se puede evadir el bloqueo con codificación, mayúsculas, barras dobles o segmentos', () => {
  for (const ruta of ['/%61dmin/', '/ADMIN/realms', '//admin', '/realms/danyris/../../admin/', '/realms/%2e%2e/admin', '/admin;jsessionid=1/', '/%2561dmin', '/Realms/Master/', '/realms/danyris/%2e%2e/master/']) {
    assert.equal(esBloqueada(ruta), true, ruta);
  }
  assert.equal(esBloqueada('/%E0%A4%A'), true, 'codificación inválida');
  assert.equal(esBloqueada('/realms/danyris/account'), false);
  assert.equal(esBloqueada('/realms/danyris/login-actions/authenticate?x=/admin'), false);
});

test('con adminUrl, el realm master se redirige al puerto de administración local y /admin sigue en 403', async () => {
  const conAdmin = crearProxy({ destino: `http://127.0.0.1:${keycloak.address().port}`, adminUrl: 'https://localhost:8444' });
  await new Promise((r) => conAdmin.listen(0, '127.0.0.1', r));
  const u = `http://127.0.0.1:${conAdmin.address().port}`;
  try {
    const previas = recibidas.length;
    const r = await fetch(`${u}/realms/master/protocol/openid-connect/auth?client_id=security-admin-console`, { redirect: 'manual' });
    assert.equal(r.status, 307);
    assert.equal(r.headers.get('location'), 'https://localhost:8444/realms/master/protocol/openid-connect/auth?client_id=security-admin-console');
    assert.equal((await fetch(`${u}/admin/master/console/`, { redirect: 'manual' })).status, 403);
    // Con contraseña (grant password) el realm master no responde por el puerto público
    const pw = await fetch(`${u}/realms/master/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=password&client_id=admin-cli&username=admin&password=x',
    });
    assert.equal(pw.status, 403);
    assert.equal((await fetch(`${u}/realms/master/clients`, { redirect: 'manual' })).status, 403);
    assert.equal(recibidas.length, previas, 'nada llegó a Keycloak');
    // El canje de código de la consola y las páginas de comprobación de sesión sí se reenvían
    const canje = await fetch(`${u}/realms/master/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=authorization_code&client_id=security-admin-console&code=abc',
    });
    assert.equal(canje.status, 200);
    assert.equal((await fetch(`${u}/realms/master/protocol/openid-connect/3p-cookies/step1.html`)).status, 200);
  } finally {
    conAdmin.close();
  }
});
