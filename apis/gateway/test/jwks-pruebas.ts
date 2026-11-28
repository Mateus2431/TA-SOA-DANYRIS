import { generateKeyPairSync, type KeyObject } from 'crypto';
import { createServer, Server } from 'http';
import * as jwt from 'jsonwebtoken';

/**
 * Publica un JWKS de prueba (como el realm danyris de Keycloak) y firma tokens RS256 con su clave.
 * Este servicio solo valida tokens; Keycloak real se usa en la demo y en las pruebas de integración.
 */
export class JwksPruebas {
  static readonly PUERTO = 39126;
  static readonly EMISOR = `http://127.0.0.1:${JwksPruebas.PUERTO}/realms/danyris`;
  private readonly privada: KeyObject;
  private readonly publica: KeyObject;
  private servidor?: Server;

  constructor() {
    const par = generateKeyPairSync('rsa', { modulusLength: 2048 });
    this.privada = par.privateKey;
    this.publica = par.publicKey;
  }

  firmar(claims: Record<string, unknown>, opciones: jwt.SignOptions = {}) {
    return jwt.sign({ typ: 'Bearer', azp: 'danyris-web', ...claims }, this.privada, {
      algorithm: 'RS256',
      keyid: 'clave-pruebas',
      issuer: JwksPruebas.EMISOR,
      audience: 'danyris-api',
      expiresIn: 600,
      ...opciones,
    });
  }

  async iniciar() {
    const jwk = { ...this.publica.export({ format: 'jwk' }), kid: 'clave-pruebas', use: 'sig', alg: 'RS256' };
    this.servidor = createServer((req, res) => {
      res.writeHead(req.url === '/realms/danyris/protocol/openid-connect/certs' ? 200 : 404, {
        'Content-Type': 'application/json',
      });
      res.end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((ok) => this.servidor!.listen(JwksPruebas.PUERTO, '127.0.0.1', ok));
  }

  async detener() {
    if (!this.servidor) return;
    this.servidor.closeAllConnections();
    await new Promise<void>((ok) => this.servidor!.close(() => ok()));
  }
}
