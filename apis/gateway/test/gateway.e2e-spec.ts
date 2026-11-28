/**
 * Pruebas del API Gateway: autenticación centralizada, enrutamiento por recurso, límite de solicitudes,
 * correlación (X-Request-Id), errores RFC 9457 y salud agregada. Los servicios de dominio se
 * sustituyen por servidores HTTP de prueba que registran lo que reciben.
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createServer, IncomingMessage, Server } from 'http';
import * as jsonwebtoken from 'jsonwebtoken';
import request from 'supertest';
import { JwksPruebas } from './jwks-pruebas';
import { opcionesTls, redirigirAHttps, SUITES_TLS } from '../src/common/tls';

const PUERTO_TICKETS = 39201;
const PUERTO_ACTIVOS = 39202;

Object.assign(process.env, {
  OIDC_ISSUER: JwksPruebas.EMISOR,
  OIDC_AUDIENCE: 'danyris-api',
  TICKETS_SERVICE_URL: `http://127.0.0.1:${PUERTO_TICKETS}`,
  ACTIVOS_SERVICE_URL: `http://127.0.0.1:${PUERTO_ACTIVOS}`,
  SEMANTICA_SERVICE_URL: 'http://127.0.0.1:39203',
  RATE_LIMIT_PER_MINUTE: '8',
  PROXY_TIMEOUT_MS: '1000',
  CORS_ORIGINS: 'http://localhost:4000',
});

// eslint-disable-next-line import/first
import { AppModule } from '../src/app.module';
// eslint-disable-next-line import/first
import { cargarConfiguracion } from '../src/configuracion';
// eslint-disable-next-line import/first
import { configurarGateway } from '../src/configurar-gateway';

interface Recibida {
  metodo: string;
  url: string;
  cabeceras: IncomingMessage['headers'];
  cuerpo: string;
}

/** Servicio de dominio simulado: responde 200 con lo que recibió. */
class ServicioFalso {
  recibidas: Recibida[] = [];
  private servidor?: Server;
  constructor(
    readonly nombre: string,
    readonly puerto: number,
  ) {}

  async iniciar() {
    this.servidor = createServer((req, res) => {
      let cuerpo = '';
      req.on('data', (c) => (cuerpo += c));
      req.on('end', () => {
        this.recibidas.push({ metodo: req.method!, url: req.url!, cabeceras: req.headers, cuerpo });
        if (req.url === '/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end('{"status":"ok"}');
        }
        if (req.url?.startsWith('/api/v1/tickets/lento')) return; // nunca responde
        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify({ data: { servicio: this.nombre, url: req.url }, meta: {} }));
      });
    });
    await new Promise<void>((ok) => this.servidor!.listen(this.puerto, '127.0.0.1', ok));
  }

  async detener() {
    if (!this.servidor) return;
    this.servidor.closeAllConnections();
    await new Promise<void>((ok) => this.servidor!.close(() => ok()));
    this.servidor = undefined;
  }
}

describe('API Gateway (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  const tickets = new ServicioFalso('tickets', PUERTO_TICKETS);
  const activos = new ServicioFalso('clientes-activos', PUERTO_ACTIVOS);
  const claves = new JwksPruebas();
  const firmar = (sub: number, opciones: jsonwebtoken.SignOptions = {}) =>
    claves.firmar(
      { sub: `kc-${sub}`, usuarioId: sub, roles: ['admin'], empresaId: 2, empresaRuc: '20512345678' },
      { expiresIn: 300, ...opciones },
    );
  const token = firmar(1);

  beforeAll(async () => {
    await Promise.all([tickets.iniciar(), activos.iniciar(), claves.iniciar()]);
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication({ bodyParser: false });
    configurarGateway(app, cargarConfiguracion());
    await app.init();
    http = request(app.getHttpServer());
  });

  afterAll(async () => {
    await Promise.all([tickets.detener(), activos.detener(), claves.detener()]);
    await app?.close();
  });

  const esProblema = (res: request.Response, status: number) => {
    expect(res.status).toBe(status);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({ status, type: expect.stringMatching(/^urn:danyris:problema:/) });
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  };

  describe('Autenticación centralizada', () => {
    it('rechaza solicitudes sin token antes de llegar al servicio (401)', async () => {
      const antes = tickets.recibidas.length;
      esProblema(await http.get('/api/v1/tickets'), 401);
      expect(tickets.recibidas.length).toBe(antes);
    });

    it('rechaza tokens con firma de otra clave, HS256, otro emisor, otra audiencia o vencidos (401)', async () => {
      const otraClave = new JwksPruebas().firmar({ sub: 'x', usuarioId: 1, roles: ['admin'] });
      esProblema(await http.get('/api/v1/tickets').set('Authorization', `Bearer ${otraClave}`), 401);
      const hs256 = jsonwebtoken.sign({ sub: 'x' }, 'x'.repeat(40), {
        issuer: JwksPruebas.EMISOR,
        audience: 'danyris-api',
      });
      esProblema(await http.get('/api/v1/tickets').set('Authorization', `Bearer ${hs256}`), 401);
      esProblema(
        await http
          .get('/api/v1/tickets')
          .set('Authorization', `Bearer ${firmar(1, { issuer: 'http://otro.test/realms/x' })}`),
        401,
      );
      esProblema(
        await http.get('/api/v1/tickets').set('Authorization', `Bearer ${firmar(1, { audience: 'otra-api' })}`),
        401,
      );
      const vencido = await http.get('/api/v1/tickets').set('Authorization', `Bearer ${firmar(1, { expiresIn: -10 })}`);
      esProblema(vencido, 401);
      expect(vencido.body.detail).toMatch(/venció/);
    });

    it('ninguna ruta de negocio es pública: el inicio de sesión lo hace Keycloak, no la API', async () => {
      const antes = tickets.recibidas.length;
      esProblema(await http.post('/api/v1/auth/login').send({ email: 'a@b.test', password: 'x' }), 401);
      expect(tickets.recibidas.length).toBe(antes);
    });

    it('acepta el token RS256 del realm y lo reenvía al servicio', async () => {
      const t = firmar(7);
      const res = await http.get('/api/v1/auth/sesion').set('Authorization', `Bearer ${t}`);
      expect(res.status).toBe(200);
      expect(tickets.recibidas.at(-1)!.cabeceras.authorization).toBe(`Bearer ${t}`);
    });
  });

  describe('Enrutamiento por recurso', () => {
    it.each([
      ['/api/v1/tickets?page=2', 'tickets'],
      ['/api/v1/usuarios/5', 'tickets'],
      ['/api/v1/notificaciones', 'tickets'],
      ['/api/v1/activos/HP-01/garantia', 'clientes-activos'],
      ['/api/v1/clientes/20512345678/activos', 'clientes-activos'],
      ['/api/v1/importaciones', 'clientes-activos'],
    ])('%s → servicio de %s (ruta y query intactas)', async (ruta, servicio) => {
      const res = await http.get(ruta).set('Authorization', `Bearer ${firmar(100)}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({ servicio, url: ruta });
    });

    it('reenvía el cuerpo y las cabeceras sin modificarlos', async () => {
      const cuerpo = { title: 'Impresora', description: 'No imprime — ñandú' };
      await http
        .post('/api/v1/tickets')
        .set('Authorization', `Bearer ${firmar(101)}`)
        .send(cuerpo);
      const ultima = tickets.recibidas.at(-1)!;
      expect(ultima.metodo).toBe('POST');
      expect(JSON.parse(ultima.cuerpo)).toEqual(cuerpo);
      expect(ultima.cabeceras.authorization).toMatch(/^Bearer /);
      expect(ultima.cabeceras['x-forwarded-for']).toBeDefined();
    });

    it('transmite archivos multipart (streaming)', async () => {
      await http
        .post('/api/v1/importaciones')
        .set('Authorization', `Bearer ${firmar(102)}`)
        .field('tipo', 'activos')
        .attach('archivo', Buffer.from('serie;tipo\nA-1;LAPTOP\n'), 'activos.csv');
      const ultima = activos.recibidas.at(-1)!;
      expect(ultima.cabeceras['content-type']).toContain('multipart/form-data');
      expect(ultima.cuerpo).toContain('A-1;LAPTOP');
    });

    it('genera y propaga el X-Request-Id (o respeta el del consumidor)', async () => {
      const res = await http.get('/api/v1/tickets').set('Authorization', `Bearer ${firmar(103)}`);
      expect(res.headers['x-request-id']).toMatch(/[0-9a-f-]{36}/);
      expect(tickets.recibidas.at(-1)!.cabeceras['x-request-id']).toBe(res.headers['x-request-id']);

      await http
        .get('/api/v1/tickets')
        .set('Authorization', `Bearer ${firmar(103)}`)
        .set('X-Request-Id', 'demo-123');
      expect(tickets.recibidas.at(-1)!.cabeceras['x-request-id']).toBe('demo-123');
    });

    it('responde 404 en recursos que no existen en la versión', async () => {
      esProblema(await http.get('/api/v1/facturas').set('Authorization', `Bearer ${token}`), 404);
      esProblema(await http.get('/api/v2/tickets').set('Authorization', `Bearer ${token}`), 404);
    });

    it('el gateway es la única autoridad CORS', async () => {
      const res = await http
        .get('/api/v1/tickets')
        .set('Authorization', `Bearer ${firmar(104)}`)
        .set('Origin', 'http://localhost:4000');
      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:4000');
      const ajeno = await http
        .get('/api/v1/tickets')
        .set('Authorization', `Bearer ${firmar(104)}`)
        .set('Origin', 'http://malicioso.test');
      expect(ajeno.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('Límite de solicitudes (RNF-04)', () => {
    it('responde 429 con Retry-After al superar el límite por usuario', async () => {
      const t = firmar(200);
      const codigos: number[] = [];
      for (let i = 0; i < 10; i++)
        codigos.push((await http.get('/api/v1/tickets').set('Authorization', `Bearer ${t}`)).status);
      expect(codigos.filter((c) => c === 200)).toHaveLength(8);
      const res = await http.get('/api/v1/tickets').set('Authorization', `Bearer ${t}`);
      esProblema(res, 429);
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      // Formato del borrador IETF vigente (draft-8): política con cuota y ventana, y estado con restantes
      expect(res.headers['ratelimit-policy']).toMatch(/^"por-usuario"; q=8; w=60/);
      expect(res.headers['ratelimit']).toMatch(/^"por-usuario"; r=0; t=\d+/);
      expect(res.headers['ratelimit-limit']).toBeUndefined(); // sin cabeceras del borrador anterior

      // otro usuario no se ve afectado
      expect((await http.get('/api/v1/tickets').set('Authorization', `Bearer ${firmar(201)}`)).status).toBe(200);
    });
  });

  describe('Fallos de los servicios', () => {
    it('responde 504 si el servicio no contesta a tiempo (PROXY_TIMEOUT_MS)', async () => {
      const inicio = Date.now();
      esProblema(await http.get('/api/v1/tickets/lento').set('Authorization', `Bearer ${firmar(300)}`), 504);
      expect(Date.now() - inicio).toBeLessThan(5000);
    });

    it('responde 503 en formato RFC 9457 si el servicio está caído, y /health lo refleja', async () => {
      await activos.detener();
      esProblema(await http.get('/api/v1/activos').set('Authorization', `Bearer ${firmar(301)}`), 503);
      const salud = await http.get('/health');
      expect(salud.status).toBe(503);
      expect(salud.body.details['clientes-activos'].status).toBe('down');
      expect(salud.body.details.tickets.status).toBe('up');
      // los tickets siguen funcionando (degradación controlada)
      expect((await http.get('/api/v1/tickets').set('Authorization', `Bearer ${firmar(301)}`)).status).toBe(200);
      await activos.iniciar();
      expect((await http.get('/health')).status).toBe(200);
    });
  });

  describe('Documentación', () => {
    it('publica Swagger UI y los contratos OpenAPI sin autenticación', async () => {
      expect((await http.get('/docs/')).status).toBe(200);
      const tk = await http.get('/docs/contratos/tickets-service.v1.yaml');
      expect(tk.status).toBe(200);
      expect(tk.text).toMatch(/openapi: 3\.1/);
      const ac = await http.get('/docs/contratos/clientes-activos-service.v1.yaml');
      expect(ac.status).toBe(200);
    });
  });

  describe('Servicio semántico (opcional, degradación controlada)', () => {
    it('si el grafo de conocimiento no responde, /semantica da 503 y la salud queda "degradado" (200)', async () => {
      const r = await http.get('/api/v1/semantica/estadisticas').set('Authorization', `Bearer ${firmar(401)}`);
      esProblema(r, 503);
      const salud = await http.get('/health');
      expect(salud.status).toBe(200);
      expect(salud.body.status).toBe('degradado');
      expect(salud.body.details.semantica).toMatchObject({ status: 'down', opcional: true });
    });
  });

  describe('Transporte (TLS, apartado 7.8.1)', () => {
    it('el puerto HTTP solo redirige a HTTPS con 308 (conserva método, ruta y consulta)', async () => {
      const servidor = redirigirAHttps(39209, 3443);
      try {
        const r = await request('http://127.0.0.1:39209').post('/api/v1/tickets?page=2').set('Host', 'localhost:3000');
        expect(r.status).toBe(308);
        expect(r.headers.location).toBe('https://localhost:3443/api/v1/tickets?page=2');
      } finally {
        servidor.close();
      }
    });

    it('sin certificado configurado no activa TLS; las suites permitidas son solo AEAD con ECDHE', () => {
      expect(opcionesTls()).toBeUndefined();
      const suites = SUITES_TLS.split(':');
      expect(suites.every((c) => c.startsWith('TLS_') || (c.startsWith('ECDHE-') && /GCM|CHACHA20/.test(c)))).toBe(
        true,
      );
      expect(SUITES_TLS).not.toMatch(/CBC|RC4|3DES|SHA1$|NULL/);
    });
  });
});
