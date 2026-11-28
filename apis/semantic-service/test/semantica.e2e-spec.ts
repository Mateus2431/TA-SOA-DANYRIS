/**
 * Pruebas del Servicio Semántico: sincronización del grafo RDF, consultas SPARQL expuestas como REST,
 * negociación de formatos RDF, aislamiento por empresa, seguridad de la consulta libre y resiliencia
 * (reintentos, interruptor de circuito y degradación). Cada respuesta se valida contra el contrato OpenAPI.
 * El almacén RDF es el servidor SPARQL local (Oxigraph) con las mismas rutas que Fuseki.
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Server } from 'http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configurarApp } from '../src/configurar-app';
import { Contrato } from './contrato';
import { DATOS, FuentesFalsas } from './fuentes-falsas';
import { JwksPruebas } from './jwks-pruebas';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { crearServidor } = require('../scripts/sparql-local');

const PUERTO_SPARQL = 39130;

describe('Servicio Semántico — API REST v1 (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let contrato: Contrato;
  const jwks = new JwksPruebas();
  const fuentes = new FuentesFalsas();
  let sparql: Server;
  const tokens = new Map<string, number>();

  const token = (usuarioId: number, empresaId: number, rol: string) => {
    const t = jwks.firmar({
      sub: `u-${usuarioId}`,
      usuarioId,
      empresaId,
      empresaRuc: DATOS[empresaId]?.empresa.ruc,
      roles: [rol],
      email: `u${usuarioId}@pruebas.test`,
      name: `Usuario ${usuarioId}`,
    });
    tokens.set(t, empresaId);
    return t;
  };
  let adminA: string;
  let userA: string;
  let tiA: string;
  let adminB: string;

  const api = async (r: request.Test) => {
    const res = await r;
    contrato.validar(res);
    return res;
  };
  const con = (t: string) => ({ Authorization: `Bearer ${t}` });
  const iniciarSparql = () =>
    new Promise<void>((ok) => {
      sparql = crearServidor().servidor;
      sparql.listen(PUERTO_SPARQL, '127.0.0.1', () => ok());
    });
  const detenerSparql = () => new Promise<void>((ok) => (sparql.closeAllConnections(), sparql.close(() => ok())));

  beforeAll(async () => {
    contrato = await Contrato.cargar('semantic-service.v1.yaml');
    await jwks.iniciar();
    await iniciarSparql();
    await fuentes.iniciar((t) => tokens.get(t) ?? null);
    adminA = token(8, 2, 'admin');
    userA = token(10, 2, 'user');
    tiA = token(9, 2, 'ti');
    adminB = token(20, 3, 'admin');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    configurarApp(app);
    await app.init();
    http = request(app.getHttpServer());
  });

  afterAll(async () => {
    await app?.close();
    await fuentes.detener();
    await jwks.detener();
    await detenerSparql().catch(() => undefined);
  });

  describe('Seguridad y sincronización', () => {
    it('exige token (401) y solo admin/super-admi sincronizan (403)', async () => {
      expect((await api(http.get('/api/v1/semantica/estadisticas'))).status).toBe(401);
      expect((await api(http.post('/api/v1/semantica/sincronizaciones').set(con(userA)))).status).toBe(403);
    });

    it('sincroniza el grafo de la empresa reenviando el token del usuario y materializa las inferencias', async () => {
      fuentes.autorizaciones = [];
      const res = await api(http.post('/api/v1/semantica/sincronizaciones').set(con(adminA)));
      expect(res.status).toBe(201);
      expect(res.headers.location).toBe('/api/v1/semantica/sincronizaciones/ultima');
      expect(res.body.data).toMatchObject({
        grafo: 'https://danyris.test/grafos/empresas/2',
        recursos: { tickets: 5, activos: 3, garantias: 2, proveedores: 2, clientes: 1, servicios: 1 },
        inferencias: { solicitudesDeGarantia: 2 },
      });
      expect(res.body.data.triples).toBeGreaterThan(80);
      expect(fuentes.autorizaciones.every((a) => a === `Bearer ${adminA}`)).toBe(true);
      const ultima = await api(http.get('/api/v1/semantica/sincronizaciones/ultima').set(con(userA)));
      expect(ultima.status).toBe(200);
      expect(ultima.body.data).toMatchObject({
        grafo: 'https://danyris.test/grafos/empresas/2',
        sincronizadoPor: 'https://danyris.test/usuarios/8',
      });
    });

    it('es idempotente: sincronizar dos veces deja el mismo grafo', async () => {
      const antes = (await http.get('/api/v1/semantica/estadisticas').set(con(adminA))).body.data;
      await http.post('/api/v1/semantica/sincronizaciones').set(con(adminA));
      const despues = (await http.get('/api/v1/semantica/estadisticas').set(con(adminA))).body.data;
      expect(despues).toEqual(antes);
    });

    it('la otra empresa tiene su propio grafo y no ve los datos de la primera', async () => {
      expect((await api(http.post('/api/v1/semantica/sincronizaciones').set(con(adminB)))).status).toBe(201);
      const b = await api(http.get('/api/v1/semantica/tickets?concepto=caso').set(con(adminB)));
      expect(b.body.data.tickets.map((t: any) => t.id)).toEqual([201]);
      const a = await api(http.get('/api/v1/semantica/tickets?concepto=caso').set(con(adminA)));
      expect(a.body.data.tickets.map((t: any) => t.id).sort()).toEqual([101, 102, 103, 104, 105]);
    });
  });

  describe('Consultas SPARQL expuestas como REST', () => {
    it('Q1: "reclamo" equivale a incidencia (incluye las solicitudes de garantía); "caso" a cualquier ticket', async () => {
      const r = await api(http.get('/api/v1/semantica/tickets?concepto=Reclamo').set(con(userA)));
      expect(r.status).toBe(200);
      const uris = r.body.data.clases.map((c: any) => c.uri);
      expect(uris).toEqual(
        expect.arrayContaining([
          'https://danyris.test/ontologia#Incidencia',
          'https://danyris.test/ontologia#Reclamo',
          'https://danyris.test/ontologia#SolicitudDeGarantia',
        ]),
      );
      expect(r.body.data.tickets.map((t: any) => t.id).sort()).toEqual([101, 102, 105]);
      const sinonimo = await api(
        http.get('/api/v1/semantica/tickets?concepto=avería&estado=completado').set(con(userA)),
      );
      expect(sinonimo.body.data.tickets.map((t: any) => t.id)).toEqual([102]);
      const nada = await api(http.get('/api/v1/semantica/tickets?concepto=nave espacial').set(con(userA)));
      expect(nada.body.data).toMatchObject({ clases: [], tickets: [] });
    });

    it('Q1 rechaza términos que podrían alterar la consulta (400)', async () => {
      const r = await api(
        http.get('/api/v1/semantica/tickets').query({ concepto: 'x" } ; DROP ALL #' }).set(con(userA)),
      );
      expect(r.status).toBe(400);
    });

    it('Q2: historial del activo con garantía vigente y sus tickets', async () => {
      const r = await api(http.get('/api/v1/semantica/activos/HP-M404-PRUEBA1/historial').set(con(userA)));
      expect(r.status).toBe(200);
      expect(r.body.data.activo).toMatchObject({
        serie: 'HP-M404-PRUEBA1',
        proveedorNombre: 'Distribuidora Tech Perú S.A.C.',
      });
      expect(r.body.data.garantias[0]).toMatchObject({ vigenteHoy: true });
      expect(r.body.data.tickets.map((t: any) => t.id)).toEqual([101, 105]);
      expect((await api(http.get('/api/v1/semantica/activos/NO-EXISTE/historial').set(con(userA)))).status).toBe(404);
    });

    it('Q3: solo son reclamables las incidencias con garantía vigente en su fecha', async () => {
      const r = await api(http.get('/api/v1/semantica/garantias/reclamables').set(con(userA)));
      expect(r.body.data.map((t: any) => t.id).sort()).toEqual([101, 105]);
      expect(r.body.data[0]).toMatchObject({
        proveedorNombre: 'Distribuidora Tech Perú S.A.C.',
        garantia: 'https://danyris.test/garantias/1',
      });
    });

    it('Q4: agrega activos, incidencias y casos en garantía por proveedor', async () => {
      const r = await api(http.get('/api/v1/semantica/proveedores/incidencias').set(con(userA)));
      const tech = r.body.data.find((p: any) => p.nombre === 'Distribuidora Tech Perú S.A.C.');
      expect(tech).toMatchObject({ activos: 2, incidencias: 3, enGarantia: 2 });
      const compu = r.body.data.find((p: any) => p.nombre === 'Importaciones CompuLima S.R.L.');
      expect(compu).toMatchObject({ activos: 1, incidencias: 0 });
    });

    it('Q5: ordena los similares por mismo activo, modelo y categoría', async () => {
      const r = await api(http.get('/api/v1/semantica/tickets/101/similares').set(con(userA)));
      expect(r.body.data[0]).toMatchObject({ id: 105, puntaje: 6 });
      expect(r.body.data[1]).toMatchObject({ id: 102, puntaje: 3 });
    });

    it('Q6: estadísticas por clase', async () => {
      const r = await api(http.get('/api/v1/semantica/estadisticas').set(con(userA)));
      const por = Object.fromEntries(r.body.data.porClase.map((c: any) => [c.etiqueta, c.recursos]));
      expect(por).toMatchObject({ Ticket: 5, Incidencia: 3, 'Solicitud de garantía': 2, Activo: 3, Garantía: 2 });
    });

    it('Q7: contexto del ticket con la garantía aplicable y el proveedor al que reclamar', async () => {
      const r = await api(http.get('/api/v1/semantica/tickets/101/contexto').set(con(userA)));
      expect(r.body.data).toMatchObject({
        fuente: 'grafo',
        degradado: false,
        activo: { serie: 'HP-M404-PRUEBA1', cliente: 'Comercial Andina del Sur S.A.C.' },
        garantia: { aplica: true, reclamableA: 'Distribuidora Tech Perú S.A.C.' },
      });
      expect(r.body.data.ticket.clases).toEqual(expect.arrayContaining(['Incidencia', 'Solicitud de garantía']));
      expect(r.body.data.otrosTicketsAbiertosDelActivo.map((t: any) => t.id)).toEqual([105]);
      const vencida = await api(http.get('/api/v1/semantica/tickets/102/contexto').set(con(userA)));
      expect(vencida.body.data.garantia).toMatchObject({ aplica: false, reclamableA: null });
      // Un ticket de otra empresa no está en este grafo.
      expect((await api(http.get('/api/v1/semantica/tickets/201/contexto').set(con(userA)))).status).toBe(404);
    });

    it('Q8: describe un recurso en Turtle y en JSON-LD (Linked Data); solo URI de danyris.test', async () => {
      const uri = 'https://danyris.test/activos/HP-M404-PRUEBA1';
      const ttl = await api(
        http.get('/api/v1/semantica/recursos').query({ uri }).set(con(userA)).set('Accept', 'text/turtle'),
      );
      expect(ttl.headers['content-type']).toMatch(/text\/turtle/);
      expect(ttl.text).toContain('<https://danyris.test/activos/HP-M404-PRUEBA1>');
      const jsonld = await api(
        http.get('/api/v1/semantica/recursos').query({ uri }).set(con(userA)).set('Accept', 'application/ld+json'),
      );
      const nodos = JSON.parse(jsonld.text);
      expect(nodos.find((n: any) => n['@id'] === uri)['https://schema.org/model'][0]['@value']).toBe(
        'LaserJet Pro M404dn',
      );
      expect(
        (await api(http.get('/api/v1/semantica/recursos').query({ uri: 'http://otro.example/x' }).set(con(userA))))
          .status,
      ).toBe(400);
    });

    it('publica la ontología en Turtle y JSON-LD', async () => {
      const ttl = await api(http.get('/api/v1/semantica/ontologia').set(con(userA)));
      expect(ttl.text).toContain('dny:Reclamo a owl:Class ; owl:equivalentClass dny:Incidencia');
      const jsonld = await api(
        http.get('/api/v1/semantica/ontologia').set(con(userA)).set('Accept', 'application/ld+json'),
      );
      expect(
        JSON.parse(jsonld.text).some((n: any) => n['@id'] === 'https://danyris.test/ontologia#SolicitudDeGarantia'),
      ).toBe(true);
    });
  });

  describe('Consulta SPARQL libre (Q9)', () => {
    it('ejecuta SELECT/ASK de solo lectura con los prefijos declarados', async () => {
      const r = await api(
        http
          .post('/api/v1/semantica/consultas')
          .set(con(tiA))
          .send({ consulta: '# comentario\nSELECT ?t WHERE { ?t a dny:Reclamo } ORDER BY ?t' }),
      );
      expect(r.status).toBe(200);
      expect(r.body.data.results.bindings).toEqual([]); // sin razonador: Reclamo no está materializado
      const ask = await api(
        http
          .post('/api/v1/semantica/consultas')
          .set(con(adminA))
          .send({ consulta: 'ASK { <https://danyris.test/tickets/101> a dny:SolicitudDeGarantia }' }),
      );
      expect(ask.body.data.boolean).toBe(true);
    });

    it('no permite leer el grafo de otra empresa ni modificar datos', async () => {
      for (const consulta of [
        'SELECT * FROM <https://danyris.test/grafos/empresas/3> WHERE { ?s ?p ?o }',
        'SELECT * WHERE { GRAPH ?g { ?s ?p ?o } }',
        'SELECT * WHERE { SERVICE <http://otro.example/sparql> { ?s ?p ?o } }',
        'INSERT DATA { <https://danyris.test/x> <https://danyris.test/y> "z" }',
        'DROP ALL',
      ]) {
        const r = await api(http.post('/api/v1/semantica/consultas').set(con(adminA)).send({ consulta }));
        expect(r.status).toBe(400);
      }
      // Sin FROM, la consulta solo ve el grafo de la empresa: el ticket de la clínica no aparece.
      const r = await api(
        http
          .post('/api/v1/semantica/consultas')
          .set(con(adminA))
          .send({ consulta: 'ASK { <https://danyris.test/tickets/201> ?p ?o }' }),
      );
      expect(r.body.data.boolean).toBe(false);
      expect(
        (await api(http.post('/api/v1/semantica/consultas').set(con(userA)).send({ consulta: 'ASK {}' }))).status,
      ).toBe(403);
    });
  });

  describe('Resiliencia (RNF-10)', () => {
    it('sin almacén RDF: el contexto se degrada a las API, las consultas dan 503 y el circuito se abre', async () => {
      await detenerSparql();
      const ctx = await api(http.get('/api/v1/semantica/tickets/101/contexto').set(con(userA)));
      expect(ctx.status).toBe(200);
      expect(ctx.body.data).toMatchObject({
        fuente: 'api',
        degradado: true,
        activo: { serie: 'HP-M404-PRUEBA1' },
        garantia: { aplica: true },
      });

      const r = await api(http.get('/api/v1/semantica/estadisticas').set(con(userA)));
      expect(r.status).toBe(503);
      expect(r.headers['retry-after']).toBeDefined();
      await http.get('/api/v1/semantica/estadisticas').set(con(userA));
      const abierto = await api(http.get('/api/v1/semantica/estadisticas').set(con(userA)));
      expect(abierto.body.detail).toContain('circuito abierto');
      const salud = await api(http.get('/health'));
      expect(salud.status).toBe(503);
      expect(salud.body.details.circuito.estado).toBe('abierto');
    });

    it('al volver el almacén, el circuito se cierra tras el enfriamiento y la sincronización restablece el grafo', async () => {
      await iniciarSparql();
      await new Promise((ok) => setTimeout(ok, 500));
      expect((await api(http.post('/api/v1/semantica/sincronizaciones').set(con(adminA)))).status).toBe(201);
      const salud = await api(http.get('/health'));
      expect(salud.status).toBe(200);
      expect(salud.body.details.circuito.estado).toBe('cerrado');
    });
  });
});
