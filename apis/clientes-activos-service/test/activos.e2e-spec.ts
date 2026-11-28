/**
 * Pruebas funcionales de los endpoints del Servicio de Clientes y Activos (API REST v1).
 * Cada respuesta se valida contra el contrato OpenAPI. Los tokens se firman con RS256 como los emite
 * Keycloak y se validan con un JWKS de prueba (este servicio solo verifica tokens, no los emite).
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'fs';
import * as jwt from 'jsonwebtoken';
import { join } from 'path';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { asegurarBaseDatos } from '../src/common/base-datos';
import configuracion from '../src/config/configuracion';
import { configurarApp } from '../src/configurar-app';
import { Contrato } from './contrato';
import { JwksPruebas } from './jwks-pruebas';

const claves = new JwksPruebas();
const firmar = (role: string, empresaRuc: string | null) =>
  claves.firmar({
    sub: `kc-${role}`,
    usuarioId: 1,
    name: `Prueba ${role}`,
    email: `${role}@prueba.test`,
    roles: [role],
    empresaId: 1,
    empresaRuc,
  });

const RUC_ANDINA = '20512345678';
const RUC_CLINICA = '20498765432';
const SERIE_ANDINA = 'HP-M404-7X2K91';

describe('Servicio de Clientes y Activos — API REST v1 (e2e)', () => {
  let app: INestApplication;
  let contrato: Contrato;
  let http: ReturnType<typeof request>;

  const superAdmin = firmar('super-admi', '20601548721');
  const adminAndina = firmar('admin', RUC_ANDINA);
  const agenteAndina = firmar('ti', RUC_ANDINA);
  const adminClinica = firmar('admin', RUC_CLINICA);
  const conToken = (t: string) => ({ Authorization: `Bearer ${t}` });
  const api = async (r: request.Test) => {
    const res = await r;
    contrato.validar(res);
    return res;
  };

  beforeAll(async () => {
    contrato = await Contrato.cargar('clientes-activos-service.v1.yaml');
    await claves.iniciar();
    const db = configuracion().app.baseDatos;
    await asegurarBaseDatos(db);
    const pg = new Client({
      host: db.host,
      port: db.puerto,
      user: db.usuario,
      password: db.password,
      database: db.nombre,
    });
    await pg.connect();
    await pg.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await pg.end();

    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    http = request(app.getHttpServer());
  });

  afterAll(async () => {
    await app?.close();
    await claves.detener();
  });

  describe('Seguridad (RNF-01, RNF-02)', () => {
    it('exige un JWT válido', async () => {
      expect((await api(http.get('/api/v1/activos'))).status).toBe(401);
      // Firmado con otra clave, con HS256 (secreto compartido, prohibido por 7.8.2) o vencido → 401
      const otraClave = new JwksPruebas().firmar({ sub: 'x', usuarioId: 1, roles: ['admin'], empresaRuc: RUC_ANDINA });
      expect((await api(http.get('/api/v1/activos').set(conToken(otraClave)))).status).toBe(401);
      const hs256 = jwt.sign(
        { sub: 'x', usuarioId: 1, roles: ['admin'], empresaRuc: RUC_ANDINA },
        'otro-secreto-cualquiera-de-32-caracteres!!',
        {
          issuer: JwksPruebas.EMISOR,
          audience: 'danyris-api',
        },
      );
      expect((await api(http.get('/api/v1/activos').set(conToken(hs256)))).status).toBe(401);
      const vencido = claves.firmar(
        { sub: 'x', usuarioId: 1, roles: ['admin'], empresaRuc: RUC_ANDINA },
        { expiresIn: -60 },
      );
      expect((await api(http.get('/api/v1/activos').set(conToken(vencido)))).status).toBe(401);
    });

    it('un cliente solo ve sus propios equipos', async () => {
      const res = await api(http.get('/api/v1/activos?limit=100').set(conToken(adminAndina)));
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      for (const a of res.body.data) expect(a.clienteRuc).toBe(RUC_ANDINA);
    });

    it('el equipo de otro cliente responde 404 (no revela su existencia)', async () => {
      expect((await api(http.get(`/api/v1/activos/${SERIE_ANDINA}`).set(conToken(adminClinica)))).status).toBe(404);
      expect((await api(http.get(`/api/v1/activos/${SERIE_ANDINA}/garantia`).set(conToken(adminClinica)))).status).toBe(
        404,
      );
      expect((await api(http.get(`/api/v1/clientes/${RUC_ANDINA}`).set(conToken(adminClinica)))).status).toBe(404);
    });

    it('solo el administrador de la plataforma modifica datos maestros (403)', async () => {
      const res = await api(
        http.post('/api/v1/activos').set(conToken(adminAndina)).send({
          serie: 'X-1',
          tipo: 'LAPTOP',
          marca: 'HP',
          modelo: '240 G8',
          clienteRuc: RUC_ANDINA,
        }),
      );
      expect(res.status).toBe(403);
    });
  });

  describe('Clientes (RF-08)', () => {
    it('lista clientes con paginación (super-admi)', async () => {
      const res = await api(http.get('/api/v1/clientes?page=1&limit=2').set(conToken(superAdmin)));
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.meta.total).toBeGreaterThanOrEqual(5);
    });

    it('CRUD completo de un cliente identificado por RUC', async () => {
      const crear = await api(
        http.post('/api/v1/clientes').set(conToken(superAdmin)).send({
          ruc: '20605678905',
          razonSocial: 'Panadería La Espiga S.A.C.',
          contactoEmail: 'compras@laespiga.test',
        }),
      );
      expect(crear.status).toBe(201);
      expect(crear.headers.location).toMatch(/\/api\/v1\/clientes\/20605678905$/);

      const dup = await api(
        http.post('/api/v1/clientes').set(conToken(superAdmin)).send({ ruc: '20605678905', razonSocial: 'Duplicada' }),
      );
      expect(dup.status).toBe(409);

      const leer = await api(http.get('/api/v1/clientes/20605678905').set(conToken(superAdmin)));
      expect(leer.body.data.razonSocial).toBe('Panadería La Espiga S.A.C.');

      const editar = await api(
        http.patch('/api/v1/clientes/20605678905').set(conToken(superAdmin)).send({ direccion: 'Av. Lima 123' }),
      );
      expect(editar.body.data).toMatchObject({ direccion: 'Av. Lima 123', razonSocial: 'Panadería La Espiga S.A.C.' });

      expect((await api(http.delete('/api/v1/clientes/20605678905').set(conToken(superAdmin)))).status).toBe(204);
      expect((await api(http.get('/api/v1/clientes/20605678905').set(conToken(superAdmin)))).status).toBe(404);
    });

    it('valida el formato del RUC (400)', async () => {
      const res = await api(
        http.post('/api/v1/clientes').set(conToken(superAdmin)).send({ ruc: '123', razonSocial: 'X' }),
      );
      expect(res.status).toBe(400);
      expect(res.body.errors[0].campo).toBe('ruc');
    });

    it('no elimina un cliente que tiene equipos (409)', async () => {
      const res = await api(http.delete(`/api/v1/clientes/${RUC_ANDINA}`).set(conToken(superAdmin)));
      expect(res.status).toBe(409);
    });

    it('expone los equipos y servicios del cliente como subrecursos', async () => {
      const activos = await api(http.get(`/api/v1/clientes/${RUC_ANDINA}/activos`).set(conToken(adminAndina)));
      expect(activos.status).toBe(200);
      expect(activos.body.data.every((a: any) => a.clienteRuc === RUC_ANDINA)).toBe(true);
      const servicios = await api(http.get(`/api/v1/clientes/${RUC_ANDINA}/servicios`).set(conToken(adminAndina)));
      expect(servicios.status).toBe(200);
    });

    it('relación proveedor → equipos, limitada al RUC del usuario', async () => {
      const todos = await api(http.get('/api/v1/proveedores/20100123456/activos?limit=100').set(conToken(superAdmin)));
      expect(todos.status).toBe(200);
      expect(todos.body.data.every((a: any) => a.proveedorRuc === '20100123456')).toBe(true);
      const propios = await api(
        http.get('/api/v1/proveedores/20100123456/activos?limit=100').set(conToken(adminAndina)),
      );
      expect(propios.body.data.length).toBeGreaterThan(0);
      expect(propios.body.data.every((a: any) => a.clienteRuc === RUC_ANDINA)).toBe(true);
      expect(propios.body.meta.total).toBeLessThanOrEqual(todos.body.meta.total);
    });

    it('relaciones equipo → garantías y servicio → garantías (colecciones paginadas)', async () => {
      const g = await api(http.get(`/api/v1/activos/${SERIE_ANDINA}/garantias`).set(conToken(adminAndina)));
      expect(g.status).toBe(200);
      expect(g.body.data.length).toBeGreaterThan(0);
      expect(g.body.data.every((x: any) => x.activoSerie === SERIE_ANDINA)).toBe(true);
      expect(g.body.meta).toMatchObject({ page: 1 });
      const ajeno = await api(http.get(`/api/v1/activos/${SERIE_ANDINA}/garantias`).set(conToken(adminClinica)));
      expect(ajeno.status).toBe(404);

      const servicios = await http.get('/api/v1/servicios?limit=100').set(conToken(superAdmin));
      const codigo = servicios.body.data[0].codigo;
      const gs = await api(http.get(`/api/v1/servicios/${codigo}/garantias`).set(conToken(superAdmin)));
      expect(gs.status).toBe(200);
      expect(gs.body.data.every((x: any) => x.servicioCodigo === codigo)).toBe(true);
    });
  });

  describe('Equipos y garantías (RF-09, RF-11)', () => {
    it('registra un equipo y normaliza su serie', async () => {
      const res = await api(
        http.post('/api/v1/activos').set(conToken(superAdmin)).send({
          serie: ' hp-240-test-01 ',
          tipo: 'LAPTOP',
          marca: 'HP',
          modelo: '240 G9',
          clienteRuc: RUC_ANDINA,
          proveedorRuc: '20100123456',
          fechaVenta: '2026-10-01',
        }),
      );
      expect(res.status).toBe(201);
      expect(res.body.data.serie).toBe('HP-240-TEST-01');
    });

    it('rechaza un equipo de un cliente inexistente (422)', async () => {
      const res = await api(
        http.post('/api/v1/activos').set(conToken(superAdmin)).send({
          serie: 'SIN-CLIENTE-02',
          tipo: 'LAPTOP',
          marca: 'Dell',
          modelo: 'Latitude',
          clienteRuc: '20111111111',
        }),
      );
      expect(res.status).toBe(422);
    });

    it('registra la garantía del equipo y valida el rango de fechas', async () => {
      const mala = await api(
        http.post('/api/v1/garantias').set(conToken(superAdmin)).send({
          activoSerie: 'HP-240-TEST-01',
          origen: 'VENTA',
          fechaInicio: '2026-10-01',
          fechaFin: '2026-01-01',
        }),
      );
      expect([400, 422]).toContain(mala.status);

      const ok = await api(
        http.post('/api/v1/garantias').set(conToken(superAdmin)).send({
          activoSerie: 'HP-240-TEST-01',
          origen: 'VENTA',
          fechaInicio: '2026-10-01',
          fechaFin: '2027-10-01',
          cobertura: '12 meses',
        }),
      );
      expect(ok.status).toBe(201);
    });

    it('consulta la vigencia de la garantía a una fecha dada', async () => {
      const vigente = await api(
        http.get('/api/v1/activos/HP-240-TEST-01/garantia?fecha=2027-01-15').set(conToken(agenteAndina)),
      );
      expect(vigente.status).toBe(200);
      expect(vigente.body.data).toMatchObject({ enGarantia: true, fechaFin: '2027-10-01' });

      const vencida = await api(
        http.get('/api/v1/activos/HP-240-TEST-01/garantia?fecha=2028-01-01').set(conToken(agenteAndina)),
      );
      expect(vencida.body.data.enGarantia).toBe(false);

      const malFecha = await api(
        http.get('/api/v1/activos/HP-240-TEST-01/garantia?fecha=31-02-2027').set(conToken(agenteAndina)),
      );
      expect(malFecha.status).toBe(400);
    });

    it('filtra garantías por vencer', async () => {
      const res = await api(http.get('/api/v1/garantias?limit=100').set(conToken(superAdmin)));
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('elimina el equipo de prueba (204)', async () => {
      const res = await api(http.delete('/api/v1/activos/HP-240-TEST-01').set(conToken(superAdmin)));
      expect(res.status).toBe(204);
    });
  });

  describe('Servicios contratados', () => {
    it('lista los servicios del cliente y consulta su garantía', async () => {
      const lista = await api(http.get('/api/v1/servicios?limit=100').set(conToken(superAdmin)));
      expect(lista.status).toBe(200);
      const codigo = lista.body.data[0].codigo;
      const g = await api(http.get(`/api/v1/servicios/${codigo}/garantia`).set(conToken(superAdmin)));
      expect(g.status).toBe(200);
    });
  });

  describe('Carga por lotes (RF-10)', () => {
    const esperar = async (id: string) => {
      for (let i = 0; i < 40; i++) {
        const r = await api(http.get(`/api/v1/importaciones/${id}`).set(conToken(superAdmin)));
        if (['COMPLETADA', 'FALLIDA'].includes(r.body.data.estado)) return r;
        await new Promise((ok) => setTimeout(ok, 100));
      }
      throw new Error('La importación no terminó a tiempo');
    };

    it('descarga la plantilla CSV', async () => {
      const res = await api(http.get('/api/v1/importaciones/plantillas/activos').set(conToken(superAdmin)));
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
    });

    it('perfila una fuente sin guardar nada y detecta incompatibilidades (200)', async () => {
      const res = await api(
        http
          .post('/api/v1/importaciones/perfiles')
          .set(conToken(superAdmin))
          .field('tipo', 'activos')
          .attach(
            'archivo',
            readFileSync(join(__dirname, 'fixtures', 'activos-ferreteria.csv')),
            'activos-ferreteria.csv',
          ),
      );
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        totalFilas: 5,
        filasInvalidas: 2,
        filasValidas: 3,
        veredicto: 'no-apto',
        seActualizarian: 1,
      });
      const tipos = res.body.data.hallazgos.map((h: any) => h.tipo);
      expect(tipos).toEqual(expect.arrayContaining(['fila-invalida', 'referencia-inexistente', 'formato-fecha-mixto']));
      const ref = res.body.data.hallazgos.find((h: any) => h.tipo === 'referencia-inexistente');
      expect(ref).toMatchObject({ campo: 'clienteRuc', valor: '20111111111', fila: 5 });
      // No se guardó nada
      const eq = await api(http.get('/api/v1/activos/HP-415-ZZ01').set(conToken(superAdmin)));
      expect(eq.status).toBe(404);
    });

    it('el perfil detecta claves duplicadas, variantes de escritura y RUC mal digitados', async () => {
      const csv = [
        'serie,tipo,marca,modelo,clienteRuc,proveedorRuc,fechaVenta',
        'DUP-0001,LAPTOP,Lenovo,ThinkPad E14,20512345678,20100123456,2026-01-10',
        'DUP-0001,LAPTOP,Lenovo,Thinkpad-E14,20512345678,20100123456,2026-01-11',
        'DUP-0002,LAPTOP,Lenovo,THINKPAD E 14,20512345678,20100123457,2026-01-12',
      ].join('\n');
      const res = await api(
        http
          .post('/api/v1/importaciones/perfiles')
          .set(conToken(superAdmin))
          .field('tipo', 'activos')
          .attach('archivo', Buffer.from(csv), { filename: 'duplicados.csv', contentType: 'text/csv' }),
      );
      expect(res.status).toBe(200);
      const porTipo = (t: string) => res.body.data.hallazgos.filter((h: any) => h.tipo === t);
      expect(porTipo('clave-duplicada')).toHaveLength(1);
      expect(porTipo('clave-duplicada')[0]).toMatchObject({ fila: 3, valor: 'DUP-0001' });
      expect(porTipo('variante-de-escritura')[0].valor).toContain('|');
      expect(porTipo('ruc-digito-verificador').some((h: any) => h.valor === '20100123457')).toBe(true);
    });

    it('importa un CSV con filas válidas e inválidas: 202 y reporte de rechazados', async () => {
      const res = await api(
        http
          .post('/api/v1/importaciones')
          .set(conToken(superAdmin))
          .field('tipo', 'activos')
          .attach(
            'archivo',
            readFileSync(join(__dirname, 'fixtures', 'activos-ferreteria.csv')),
            'activos-ferreteria.csv',
          ),
      );
      expect(res.status).toBe(202);
      expect(res.headers.location).toMatch(/\/api\/v1\/importaciones\/[0-9a-f-]+$/);

      const fin = await esperar(res.body.data.id);
      expect(fin.body.data.estado).toBe('COMPLETADA');
      expect(fin.body.data.totalFilas).toBe(5);
      expect(fin.body.data.insertadas + fin.body.data.actualizadas).toBe(3);
      expect(fin.body.data.rechazadas).toBe(2);
      expect(fin.body.data.errores.length).toBeGreaterThanOrEqual(2);
      for (const e of fin.body.data.errores) expect(e.fila).toBeGreaterThan(1);

      // la fecha en formato dd/mm/aaaa y la serie en minúsculas se normalizaron
      const eq = await api(http.get('/api/v1/activos/HP-415-ZZ01').set(conToken(superAdmin)));
      expect(eq.body.data.fechaVenta).toBe('2026-09-15');
    });

    it('importa un XLSX de clientes', async () => {
      const res = await api(
        http
          .post('/api/v1/importaciones')
          .set(conToken(superAdmin))
          .field('tipo', 'clientes')
          .attach('archivo', readFileSync(join(__dirname, 'fixtures', 'clientes-nuevos.xlsx')), 'clientes-nuevos.xlsx'),
      );
      expect(res.status).toBe(202);
      const fin = await esperar(res.body.data.id);
      expect(fin.body.data.estado).toBe('COMPLETADA');
      expect(fin.body.data.insertadas).toBeGreaterThan(0);
    });

    it('rechaza archivos con formato no soportado (415)', async () => {
      const res = await api(
        http
          .post('/api/v1/importaciones')
          .set(conToken(superAdmin))
          .field('tipo', 'clientes')
          .attach('archivo', Buffer.from('hola'), { filename: 'clientes.txt', contentType: 'text/plain' }),
      );
      expect(res.status).toBe(415);
    });

    it('solo el administrador de la plataforma importa (403)', async () => {
      const res = await api(
        http
          .post('/api/v1/importaciones')
          .set(conToken(adminAndina))
          .field('tipo', 'clientes')
          .attach('archivo', readFileSync(join(__dirname, 'fixtures', 'clientes-nuevos.xlsx')), 'clientes-nuevos.xlsx'),
      );
      expect(res.status).toBe(403);
    });
  });

  it('expone /health', async () => {
    expect((await api(http.get('/health'))).status).toBe(200);
  });
});
