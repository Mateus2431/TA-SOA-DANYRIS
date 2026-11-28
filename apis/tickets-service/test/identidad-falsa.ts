import { generateKeyPairSync, randomUUID, type KeyObject } from 'crypto';
import { createServer, IncomingMessage, Server } from 'http';
import * as jwt from 'jsonwebtoken';

/**
 * Doble de prueba de Keycloak para las pruebas e2e (no reemplaza a Keycloak en la demo):
 *  - publica un JWKS con una clave RSA generada para la prueba y firma tokens RS256 como el realm;
 *  - atiende la cuenta de servicio (client_credentials) y la API de administración de usuarios
 *    que usa el Servicio de Tickets, guardando las cuentas en memoria para verificarlas.
 * La integración con un Keycloak real se prueba con scripts/pruebas-keycloak.js y Newman.
 */
export class KeycloakFalso {
  static readonly PUERTO = 39124;
  static readonly EMISOR = `http://127.0.0.1:${KeycloakFalso.PUERTO}/realms/danyris`;

  private readonly privada: KeyObject;
  private readonly publica: KeyObject;
  private readonly kid = 'clave-pruebas';
  private servidor?: Server;
  /** Cuentas creadas por la API (id → representación). */
  readonly cuentas = new Map<string, any>();
  readonly roles = new Map<string, string[]>();
  readonly cierresDeSesion: string[] = [];
  disponible = true;

  constructor() {
    const par = generateKeyPairSync('rsa', { modulusLength: 2048 });
    this.privada = par.privateKey;
    this.publica = par.publicKey;
  }

  /** Firma un token de acceso con los claims del realm danyris. */
  firmar(claims: Record<string, unknown>, opciones: jwt.SignOptions = {}) {
    const opts: jwt.SignOptions = {
      algorithm: 'RS256',
      keyid: this.kid,
      issuer: KeycloakFalso.EMISOR,
      audience: 'danyris-api',
      expiresIn: 300,
      ...opciones,
    };
    if (opts.expiresIn === undefined) delete opts.expiresIn;
    return jwt.sign({ typ: 'Bearer', azp: 'danyris-web', ...claims }, this.privada, opts);
  }

  async iniciar() {
    const jwk = { ...this.publica.export({ format: 'jwk' }), kid: this.kid, use: 'sig', alg: 'RS256' };
    this.servidor = createServer(async (req, res) => {
      const json = (status: number, cuerpo?: unknown, cabeceras: Record<string, string> = {}) => {
        res.writeHead(status, { 'Content-Type': 'application/json', ...cabeceras });
        res.end(cuerpo === undefined ? '' : JSON.stringify(cuerpo));
      };
      if (!this.disponible) {
        req.socket.destroy();
        return;
      }
      const url = new URL(req.url ?? '/', 'http://x');
      const ruta = url.pathname;
      const cuerpo = await leer(req);
      if (ruta === '/realms/danyris/protocol/openid-connect/certs') return json(200, { keys: [jwk] });
      if (ruta === '/realms/danyris/protocol/openid-connect/token')
        return json(200, { access_token: 'token-admin', expires_in: 300 });

      const base = '/admin/realms/danyris';
      if (ruta === `${base}/users` && req.method === 'POST') {
        const c = JSON.parse(cuerpo);
        if ([...this.cuentas.values()].some((x) => x.email === c.email))
          return json(409, { errorMessage: 'User exists with same email' });
        const clave = c.credentials?.[0]?.value ?? '';
        if (clave.length < 12 || clave.toLowerCase() === 'danyris2026*')
          return json(400, { error: 'invalidPasswordMinLengthMessage' });
        const id = randomUUID();
        this.cuentas.set(id, { id, ...c });
        this.roles.set(id, []);
        return json(201, undefined, { Location: `http://127.0.0.1:${KeycloakFalso.PUERTO}${base}/users/${id}` });
      }
      if (ruta === `${base}/users` && req.method === 'GET') {
        const email = url.searchParams.get('email');
        return json(
          200,
          [...this.cuentas.values()].filter((c) => c.email === email),
        );
      }
      const m = new RegExp(`^${base}/users/([^/]+)(/.*)?$`).exec(ruta);
      if (m) {
        const [, id, resto] = m;
        const cuenta = this.cuentas.get(id);
        if (!cuenta) return json(404, { error: 'User not found' });
        if (!resto && req.method === 'GET') return json(200, cuenta);
        if (!resto && req.method === 'PUT') {
          this.cuentas.set(id, { ...cuenta, ...JSON.parse(cuerpo) });
          return json(204);
        }
        if (!resto && req.method === 'DELETE') {
          this.cuentas.delete(id);
          return json(204);
        }
        if (resto === '/logout') {
          this.cierresDeSesion.push(id);
          return json(204);
        }
        if (resto === '/reset-password') {
          const c = JSON.parse(cuerpo);
          if (String(c.value).length < 12) return json(400, { error: 'invalidPasswordMinLengthMessage' });
          return json(204);
        }
        if (resto === '/role-mappings/realm') {
          const actuales = this.roles.get(id) ?? [];
          if (req.method === 'GET')
            return json(
              200,
              actuales.map((name) => ({ id: name, name })),
            );
          const lista = (JSON.parse(cuerpo) as { name: string }[]).map((r) => r.name);
          this.roles.set(
            id,
            req.method === 'POST' ? [...new Set([...actuales, ...lista])] : actuales.filter((r) => !lista.includes(r)),
          );
          return json(204);
        }
      }
      const rol = new RegExp(`^${base}/roles/([^/]+)$`).exec(ruta);
      if (rol) return json(200, { id: decodeURIComponent(rol[1]), name: decodeURIComponent(rol[1]) });
      return json(404, { error: 'not found' });
    });
    await new Promise<void>((ok) => this.servidor!.listen(KeycloakFalso.PUERTO, '127.0.0.1', ok));
  }

  cuentaPorCorreo(email: string) {
    return [...this.cuentas.values()].find((c) => c.email === email);
  }

  async detener() {
    if (!this.servidor) return;
    this.servidor.closeAllConnections();
    await new Promise<void>((ok) => this.servidor!.close(() => ok()));
  }
}

function leer(req: IncomingMessage): Promise<string> {
  return new Promise((ok) => {
    let datos = '';
    req.on('data', (c) => (datos += c));
    req.on('end', () => ok(datos));
  });
}
