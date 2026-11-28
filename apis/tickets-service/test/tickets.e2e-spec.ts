/**
 * Pruebas funcionales de los endpoints del Servicio de Tickets (API REST v1).
 * Cada respuesta se valida contra el contrato OpenAPI (código documentado + esquema del cuerpo).
 * Se ejecutan sobre una base PostgreSQL de pruebas que se recrea con los datos de demostración.
 */
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Contrato } from './contrato';
import { Client } from 'pg';
import configuracion from '../src/config/configuracion';
import * as jwt from 'jsonwebtoken';
import { ActivosFalso, crearApp, keycloak, token } from './app-pruebas';
import { KeycloakFalso } from './identidad-falsa';
import { createHash, X509Certificate } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { verificarFirmado } from '../src/criptografia/firma.service';
import { ClamdFalso, EICAR, zipConArchivo } from './antivirus-falso';
import { readdirSync } from 'fs';

describe('Servicio de Tickets — API REST v1 (e2e)', () => {
  let app: INestApplication;
  let contrato: Contrato;
  let http: ReturnType<typeof request>;
  const activos = new ActivosFalso('HP-PB450-TEST01');
  const clamd = new ClamdFalso();

  // Tokens por rol (empresa Comercial Andina del Sur, salvo indicación)
  let admin: string;
  let agente: string;
  let solicitante: string;
  let otraEmpresa: string;
  let superAdmin: string;
  let agenteId: number;

  /** Ejecuta la solicitud, valida contra el contrato y devuelve la respuesta. */
  const api = async (r: request.Test) => {
    const res = await r;
    contrato.validar(res);
    return res;
  };
  const conToken = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    contrato = await Contrato.cargar('tickets-service.v1.yaml');
    await keycloak.iniciar();
    await clamd.iniciar();
    app = await crearApp();
    http = request(app.getHttpServer());
    admin = await token(app, 'admin@andina.test');
    agente = await token(app, 'ti@andina.test');
    solicitante = await token(app, 'caja@andina.test');
    otraEmpresa = await token(app, 'admin@clinica-santarosa.test');
    superAdmin = await token(app, 'superadmin@danyris.test');
    const yo = await http.get('/api/v1/usuarios?role=ti').set(conToken(admin));
    agenteId = yo.body.data.find((u: any) => u.email === 'ti@andina.test').id;
  });

  afterAll(async () => {
    await activos.detener();
    await clamd.detener();
    await keycloak.detener();
    await app?.close();
  });

  describe('Autenticación con Keycloak (RF-01, RNF-01, control 8.5)', () => {
    it('acepta el token RS256 del realm y expone la sesión vigente', async () => {
      const res = await api(http.get('/api/v1/auth/sesion').set(conToken(admin)));
      expect(res.status).toBe(200);
      expect(res.body.data.usuario).toMatchObject({ email: 'admin@andina.test', role: 'admin' });
      expect(res.body.data.empresa.ruc).toBe('20512345678');
      expect(res.body.data.token.emisor).toBe(KeycloakFalso.EMISOR);
    });

    it('ya no existe el inicio de sesión con contraseña en la API (lo hace Keycloak)', async () => {
      const res = await http.post('/api/v1/auth/login').send({ email: 'admin@andina.test', password: 'x' });
      expect([401, 404]).toContain(res.status);
    });

    it('exige token en los recursos protegidos', async () => {
      const res = await api(http.get('/api/v1/tickets'));
      expect(res.status).toBe(401);
      const basura = await api(http.get('/api/v1/tickets').set(conToken('token.invalido.x')));
      expect(basura.status).toBe(401);
    });

    it('rechaza tokens vencidos, de otra audiencia, de otro emisor o firmados con otra clave/algoritmo', async () => {
      const claims = { sub: 'x', usuarioId: 8, roles: ['admin'], empresaId: 2 };
      const vencido = keycloak.firmar({ ...claims, exp: Math.floor(Date.now() / 1000) - 10 }, { expiresIn: undefined });
      const otraAudiencia = keycloak.firmar(claims, { audience: 'otra-api' });
      const otroEmisor = keycloak.firmar(claims, { issuer: 'http://malicioso.test/realms/danyris' });
      const hs256 = jwt.sign(
        { ...claims, aud: 'danyris-api', iss: KeycloakFalso.EMISOR },
        'secreto-compartido-de-32-caracteres!!',
      );
      const otraClave = new KeycloakFalso().firmar(claims);
      for (const t of [vencido, otraAudiencia, otroEmisor, hs256, otraClave]) {
        const res = await api(http.get('/api/v1/tickets').set(conToken(t)));
        expect(res.status).toBe(401);
      }
    });

    it('rechaza un token sin el claim usuarioId o sin rol de la aplicación', async () => {
      const sinUsuario = keycloak.firmar({ sub: 'x', roles: ['admin'] });
      const sinRol = keycloak.firmar({ sub: 'x', usuarioId: 8, roles: ['offline_access'] });
      expect((await api(http.get('/api/v1/tickets').set(conToken(sinUsuario)))).status).toBe(401);
      expect((await api(http.get('/api/v1/tickets').set(conToken(sinRol)))).status).toBe(401);
    });

    it('toma rol y empresa vigentes de la base, no del token (un rol "inflado" no sirve)', async () => {
      const inflado = await token(app, 'caja@andina.test', { roles: ['super-admi'], empresaId: 3 });
      const res = await api(http.get('/api/v1/empresas').set(conToken(inflado)));
      expect(res.status).toBe(403);
    });
  });

  describe('Consulta de tickets (RF-04)', () => {
    it('lista con paginación y metadatos', async () => {
      const res = await api(http.get('/api/v1/tickets?page=1&limit=5').set(conToken(admin)));
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeLessThanOrEqual(5);
      expect(res.body.meta).toMatchObject({ page: 1, limit: 5 });
      expect(res.body.meta.total).toBeGreaterThan(0);
      expect(res.headers['x-request-id']).toBeDefined();
    });

    it('filtra por estado y prioridad', async () => {
      const res = await api(http.get('/api/v1/tickets?status=resuelto&prioridad=alta').set(conToken(admin)));
      expect(res.status).toBe(200);
      for (const t of res.body.data) expect(t).toMatchObject({ status: 'resuelto', prioridad: 'alta' });
    });

    it('rechaza filtros con valores fuera del contrato (400)', async () => {
      const res = await api(http.get('/api/v1/tickets?status=cerrado&limit=500').set(conToken(admin)));
      expect(res.status).toBe(400);
      expect(res.body.errors.map((e: any) => e.campo)).toEqual(expect.arrayContaining(['status', 'limit']));
    });

    it('un usuario solo ve sus propios tickets', async () => {
      const res = await api(http.get('/api/v1/tickets?limit=100').set(conToken(solicitante)));
      const yo = (await http.get('/api/v1/usuarios/me').set(conToken(solicitante))).body.data?.id;
      for (const t of res.body.data) {
        expect([t.creator?.id, t.usuarioSolicitante?.id]).toContain(yo ?? t.creator?.id);
      }
    });
  });

  describe('Ciclo de vida completo del ticket (RF-03, RF-05, RF-06, RF-07)', () => {
    let id: number;

    it('registra un ticket (201 + Location)', async () => {
      const res = await api(
        http.post('/api/v1/tickets').set(conToken(solicitante)).send({
          title: 'Impresora no imprime',
          description: 'La impresora de caja muestra error de papel atascado.',
          tipo: 'incidencia',
          prioridad: 'alta',
          categoria: 'hardware',
        }),
      );
      expect(res.status).toBe(201);
      expect(res.headers.location).toMatch(/\/api\/v1\/tickets\/\d+$/);
      expect(res.body.data).toMatchObject({ status: 'no iniciado', prioridad: 'alta', categoria: 'HARDWARE' });
      id = res.body.data.id;
    });

    it('valida los datos de entrada (400 con detalle por campo)', async () => {
      const res = await api(
        http
          .post('/api/v1/tickets')
          .set(conToken(solicitante))
          .send({ description: 'x', prioridad: 'urgentisima', extra: 1 }),
      );
      expect(res.status).toBe(400);
      const campos = res.body.errors.map((e: any) => e.campo);
      expect(campos).toEqual(expect.arrayContaining(['title', 'prioridad']));
    });

    it('no permite saltar estados (409)', async () => {
      const res = await api(
        http.patch(`/api/v1/tickets/${id}/estado`).set(conToken(admin)).send({ status: 'resuelto' }),
      );
      expect(res.status).toBe(409);
      expect(res.body.type).toBe('urn:danyris:problema:transicion-invalida');
    });

    it('solo un administrador asigna (403 para el solicitante)', async () => {
      const res = await api(
        http.patch(`/api/v1/tickets/${id}/asignacion`).set(conToken(solicitante)).send({ assignedToId: agenteId }),
      );
      expect(res.status).toBe(403);
    });

    it('asigna un agente y pasa a "asignado"', async () => {
      const res = await api(
        http.patch(`/api/v1/tickets/${id}/asignacion`).set(conToken(admin)).send({ assignedToId: agenteId }),
      );
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('asignado');
      expect(res.body.data.assignedTo.id).toBe(agenteId);
    });

    it('rechaza asignar a un agente de otra empresa (422)', async () => {
      const otros = await http.get('/api/v1/usuarios?role=ti').set(conToken(otraEmpresa));
      const ajeno = otros.body.data[0].id;
      const res = await api(
        http.patch(`/api/v1/tickets/${id}/asignacion`).set(conToken(admin)).send({ assignedToId: ajeno }),
      );
      expect(res.status).toBe(422);
    });

    it('el agente asignado lo atiende: asignado → en proceso → resuelto', async () => {
      const r1 = await api(
        http.patch(`/api/v1/tickets/${id}/estado`).set(conToken(agente)).send({ status: 'en proceso' }),
      );
      expect(r1.status).toBe(200);
      expect(r1.body.data.startedAt).toBeTruthy();
      const r2 = await api(
        http
          .patch(`/api/v1/tickets/${id}/estado`)
          .set(conToken(agente))
          .send({ status: 'resuelto', mensaje: 'Se cambió el rodillo.' }),
      );
      expect(r2.status).toBe(200);
      expect(r2.body.data.status).toBe('resuelto');
    });

    it('el solicitante no puede cambiar el estado (403)', async () => {
      const res = await api(
        http.patch(`/api/v1/tickets/${id}/estado`).set(conToken(solicitante)).send({ status: 'en proceso' }),
      );
      expect(res.status).toBe(403);
    });

    it('nadie completa el ticket con PATCH /estado: solo con la conformidad del solicitante (409)', async () => {
      const res = await api(
        http.patch(`/api/v1/tickets/${id}/estado`).set(conToken(agente)).send({ status: 'completado' }),
      );
      expect(res.status).toBe(409);
      expect(res.body.detail).toContain('conformidad');
    });

    it('el agente no puede registrar la conformidad en lugar del solicitante (403)', async () => {
      const res = await api(
        http.put(`/api/v1/tickets/${id}/conformidad`).set(conToken(agente)).send({ conforme: true }),
      );
      expect(res.status).toBe(403);
    });

    it('el solicitante rechaza la resolución y el ticket se reabre', async () => {
      const res = await api(
        http
          .put(`/api/v1/tickets/${id}/conformidad`)
          .set(conToken(solicitante))
          .send({ conforme: false, mensaje: 'Sigue fallando' }),
      );
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ status: 'en proceso', rechazadoPorUsuario: true });
    });

    it('tras resolver de nuevo, la conformidad del solicitante completa el ticket en una sola operación', async () => {
      await api(http.patch(`/api/v1/tickets/${id}/estado`).set(conToken(agente)).send({ status: 'resuelto' }));
      const conf = await api(
        http.put(`/api/v1/tickets/${id}/conformidad`).set(conToken(solicitante)).send({ conforme: true }),
      );
      expect(conf.status).toBe(200);
      expect(conf.body.data).toMatchObject({ status: 'completado', confirmadoPorUsuario: true });
      expect(conf.body.data.fechaConfirmacion).toBeTruthy();
    });

    it('emite la constancia de conformidad firmada (ECDSA P-384) y detecta cualquier alteración', async () => {
      const res = await api(http.get(`/api/v1/tickets/${id}/constancia`).set(conToken(solicitante)));
      expect(res.status).toBe(200);
      const c = res.body.data;
      expect(c.documento).toMatchObject({ tipo: 'constancia-de-conformidad', ticket: { id, estado: 'completado' } });
      expect(c.documento.ticket.uri).toBe(`https://danyris.test/tickets/${id}`);
      expect(c.firma.algoritmo).toBe('ECDSA-P384-SHA384');
      const ca = new X509Certificate(
        readFileSync(resolve(__dirname, '../../tests/fixtures/pki-pruebas/ca-pruebas.crt')),
      );
      expect(verificarFirmado(c, ca)).toMatchObject({ valido: true, firmaValida: true, emitidoPorCa: true });
      // Cambiar un dato del documento (o la serialización firmada) invalida la constancia.
      const alterada = structuredClone(c);
      alterada.documento.ticket.prioridad = 'muy_bajo';
      expect(verificarFirmado(alterada, ca).valido).toBe(false);
      alterada.firma.canonico = alterada.firma.canonico.replace(/"prioridad":"[^"]+"/, '"prioridad":"muy_bajo"');
      expect(verificarFirmado(alterada, ca).firmaValida).toBe(false);
      // Otra empresa no la obtiene.
      const ajena = await api(http.get(`/api/v1/tickets/${id}/constancia`).set(conToken(otraEmpresa)));
      expect(ajena.status).toBe(404);
    });

    it('la conformidad solo se registra sobre un ticket resuelto (409)', async () => {
      const res = await api(
        http.put(`/api/v1/tickets/${id}/conformidad`).set(conToken(solicitante)).send({ conforme: true }),
      );
      expect(res.status).toBe(409);
    });

    it('un ticket completado ya no admite cambios (409)', async () => {
      const res = await api(
        http.patch(`/api/v1/tickets/${id}/estado`).set(conToken(admin)).send({ status: 'en proceso' }),
      );
      expect(res.status).toBe(409);
      const com = await api(
        http.post(`/api/v1/tickets/${id}/comentarios`).set(conToken(solicitante)).send({ mensaje: 'Gracias' }),
      );
      expect(com.status).toBe(409);
    });

    it('registra el historial de cada cambio con fecha y responsable', async () => {
      const res = await api(http.get(`/api/v1/tickets/${id}/historial`).set(conToken(admin)));
      expect(res.status).toBe(200);
      const transiciones = res.body.data.filter((h: any) => h.statusNuevo).map((h: any) => h.statusNuevo);
      expect(transiciones).toEqual(expect.arrayContaining(['asignado', 'en proceso', 'resuelto', 'completado']));
      for (const h of res.body.data) {
        expect(h.fecha).toBeDefined();
        expect(h.actualizadoPor).toBeDefined();
      }
    });
  });

  describe('Comentarios y adjuntos', () => {
    let id: number;
    beforeAll(async () => {
      const r = await http
        .post('/api/v1/tickets')
        .set(conToken(solicitante))
        .send({ title: 'Acceso VPN', description: 'Solicito acceso a la VPN.' });
      id = r.body.data.id;
    });

    it('agrega un comentario con archivo adjunto (multipart)', async () => {
      const res = await api(
        http
          .post(`/api/v1/tickets/${id}/comentarios`)
          .set(conToken(solicitante))
          .field('mensaje', 'Adjunto la captura del error')
          .attach('archivos', Buffer.from('%PDF-1.4 prueba'), {
            filename: 'captura.pdf',
            contentType: 'application/pdf',
          }),
      );
      expect(res.status).toBe(201);
      expect(res.body.data.adjuntoNombre).toHaveLength(1);
    });

    it('descarga el adjunto solo con un token de la misma empresa', async () => {
      const hist = await http.get(`/api/v1/tickets/${id}/historial`).set(conToken(solicitante));
      const archivo = hist.body.data.find((h: any) => h.adjuntoNombre?.length).adjuntoNombre[0];
      const ok = await http.get(`/api/v1/tickets/${id}/adjuntos/${archivo}`).set(conToken(admin));
      expect(ok.status).toBe(200);
      const ajeno = await api(http.get(`/api/v1/tickets/${id}/adjuntos/${archivo}`).set(conToken(otraEmpresa)));
      expect(ajeno.status).toBe(404);
    });

    it('registra adjuntos con POST /tickets/{id}/adjuntos (201 + Location) y los lista', async () => {
      const res = await api(
        http
          .post(`/api/v1/tickets/${id}/adjuntos`)
          .set(conToken(solicitante))
          .attach('archivos', Buffer.from('%PDF-1.7 informe'), {
            filename: 'informe.pdf',
            contentType: 'application/pdf',
          })
          .attach('archivos', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]), {
            filename: 'foto.png',
            contentType: 'image/png',
          }),
      );
      expect(res.status).toBe(201);
      expect(res.body.data).toHaveLength(2);
      expect(res.headers.location).toBe(res.body.data[0].url);
      expect(res.body.data[1]).toMatchObject({ tipo: 'image/png', origen: 'adjunto' });

      const lista = await api(http.get(`/api/v1/tickets/${id}/adjuntos`).set(conToken(admin)));
      expect(lista.status).toBe(200);
      expect(lista.body.data.length).toBeGreaterThanOrEqual(3);
      const descarga = await http.get(lista.body.data[2].url).set(conToken(admin));
      expect(descarga.status).toBe(200);
    });

    it('guarda el SHA-256 y SHA-512 de cada adjunto y los entrega al listar y al descargar (Repr-Digest)', async () => {
      const contenido = Buffer.from('%PDF-1.7 acta de entrega del equipo');
      const res = await api(
        http
          .post(`/api/v1/tickets/${id}/adjuntos`)
          .set(conToken(solicitante))
          .attach('archivos', contenido, { filename: 'acta.pdf', contentType: 'application/pdf' }),
      );
      const esperado = {
        sha256: createHash('sha256').update(contenido).digest('hex'),
        sha512: createHash('sha512').update(contenido).digest('hex'),
      };
      expect(res.body.data[0].huellas).toEqual(esperado);
      const lista = await api(http.get(`/api/v1/tickets/${id}/adjuntos`).set(conToken(admin)));
      expect(lista.body.data.find((a: any) => a.nombre === res.body.data[0].nombre).huellas).toEqual(esperado);
      const descarga = await http.get(res.body.data[0].url).set(conToken(admin));
      expect(descarga.status).toBe(200);
      expect(descarga.headers['repr-digest']).toContain(
        `sha-512=:${Buffer.from(esperado.sha512, 'hex').toString('base64')}:`,
      );
    });

    it('no entrega un adjunto modificado en el disco: su SHA-512 ya no coincide (409)', async () => {
      const res = await http
        .post(`/api/v1/tickets/${id}/adjuntos`)
        .set(conToken(solicitante))
        .attach('archivos', Buffer.from('%PDF-1.7 original'), {
          filename: 'original.pdf',
          contentType: 'application/pdf',
        });
      const nombre = res.body.data[0].nombre;
      writeFileSync(resolve(process.env.UPLOADS_DIR!, nombre), '%PDF-1.7 alterado fuera de la aplicacion');
      const descarga = await api(http.get(res.body.data[0].url).set(conToken(admin)));
      expect(descarga.status).toBe(409);
      expect(descarga.body.detail).toContain('SHA-512');
    });

    it('analiza cada adjunto con el antivirus y rechaza el archivo de prueba EICAR (422) sin guardarlo', async () => {
      const antes = clamd.analizados;
      const limpio = await api(
        http
          .post(`/api/v1/tickets/${id}/adjuntos`)
          .set(conToken(solicitante))
          .attach('archivos', Buffer.from('%PDF-1.4 limpio'), {
            filename: 'limpio.pdf',
            contentType: 'application/pdf',
          }),
      );
      expect(limpio.status).toBe(201);
      expect(clamd.analizados).toBe(antes + 1);

      const archivosAntes = readdirSync(process.env.UPLOADS_DIR!).length;
      // .docx = contenedor ZIP: pasa la verificación de tipo y el antivirus revisa su contenido
      const docx = zipConArchivo('eicar.com', Buffer.from(EICAR, 'latin1'));
      const res = await api(
        http
          .post(`/api/v1/tickets/${id}/adjuntos`)
          .set(conToken(solicitante))
          .attach('archivos', docx, { filename: 'informe.docx', contentType: 'application/octet-stream' }),
      );
      expect(res.status).toBe(422);
      expect(res.body.type).toBe('urn:danyris:problema:archivo-malicioso');
      expect(res.body.detail).toContain('EICAR');
      expect(readdirSync(process.env.UPLOADS_DIR!).length).toBe(archivosAntes);
      // Evento de seguridad para Wazuh (sin el contenido del archivo)
      const registro = readFileSync(process.env.LOG_SEGURIDAD_ARCHIVO!, 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l));
      expect(registro.at(-1)).toMatchObject({
        componente: 'tickets-service',
        evento: 'malware-detectado',
        archivo: 'informe.docx',
        ticketId: id,
      });
    });

    it('si el antivirus no responde, la carga se rechaza (503) en lugar de aceptar archivos sin analizar', async () => {
      await clamd.detener();
      try {
        const res = await api(
          http
            .post(`/api/v1/tickets/${id}/adjuntos`)
            .set(conToken(solicitante))
            .attach('archivos', Buffer.from('%PDF-1.4 sin analizar'), {
              filename: 'pendiente.pdf',
              contentType: 'application/pdf',
            }),
        );
        expect(res.status).toBe(503);
      } finally {
        await clamd.iniciar();
      }
    });

    it('POST /adjuntos sin archivos responde 400', async () => {
      const res = await api(http.post(`/api/v1/tickets/${id}/adjuntos`).set(conToken(solicitante)).field('x', '1'));
      expect(res.status).toBe(400);
    });

    it('rechaza un archivo cuyo contenido no coincide con su extensión (415)', async () => {
      const res = await api(
        http
          .post(`/api/v1/tickets/${id}/adjuntos`)
          .set(conToken(solicitante))
          .attach('archivos', Buffer.from('MZ\x90\x00 ejecutable'), {
            filename: 'factura.pdf',
            contentType: 'application/pdf',
          }),
      );
      expect(res.status).toBe(415);
    });

    it('otra empresa no puede adjuntar ni listar (404)', async () => {
      const lista = await api(http.get(`/api/v1/tickets/${id}/adjuntos`).set(conToken(otraEmpresa)));
      expect(lista.status).toBe(404);
      const sube = await api(
        http
          .post(`/api/v1/tickets/${id}/adjuntos`)
          .set(conToken(otraEmpresa))
          .attach('archivos', Buffer.from('%PDF-1.4 x'), { filename: 'x.pdf', contentType: 'application/pdf' }),
      );
      expect(sube.status).toBe(404);
    });

    it('rechaza tipos de archivo no permitidos (415)', async () => {
      const res = await api(
        http
          .post(`/api/v1/tickets/${id}/comentarios`)
          .set(conToken(solicitante))
          .field('mensaje', 'script')
          .attach('archivos', Buffer.from('echo hola'), { filename: 'virus.sh', contentType: 'application/x-sh' }),
      );
      expect(res.status).toBe(415);
    });
  });

  describe('Aislamiento multiempresa (RF-02, RNF-02)', () => {
    let idAndina: number;
    beforeAll(async () => {
      const r = await http
        .post('/api/v1/tickets')
        .set(conToken(solicitante))
        .send({ title: 'Ticket privado', description: 'Solo Andina.' });
      idAndina = r.body.data.id;
    });

    it.each([
      ['GET', (id: number) => `/api/v1/tickets/${id}`],
      ['GET', (id: number) => `/api/v1/tickets/${id}/historial`],
    ])('%s de otra empresa responde 404 (no revela existencia)', async (_m, ruta) => {
      const res = await api(http.get(ruta(idAndina)).set(conToken(otraEmpresa)));
      expect(res.status).toBe(404);
    });

    it('PATCH de otra empresa responde 404', async () => {
      const res = await api(
        http
          .patch(`/api/v1/tickets/${idAndina}`)
          .set(conToken(otraEmpresa))
          .send({ prioridad: 'baja' as any }),
      );
      expect([400, 404]).toContain(res.status);
      const res2 = await api(
        http.patch(`/api/v1/tickets/${idAndina}`).set(conToken(otraEmpresa)).send({ prioridad: 'bajo' }),
      );
      expect(res2.status).toBe(404);
    });

    it('el listado de otra empresa no incluye el ticket', async () => {
      const res = await http.get('/api/v1/tickets?limit=100').set(conToken(otraEmpresa));
      expect(res.body.data.map((t: any) => t.id)).not.toContain(idAndina);
    });

    it('usuarios y empresas también quedan aislados', async () => {
      const usuarios = await api(http.get('/api/v1/usuarios?limit=100').set(conToken(otraEmpresa)));
      expect(usuarios.body.data.every((u: any) => !u.email.endsWith('@andina.test'))).toBe(true);
      const empresas = await api(http.get('/api/v1/empresas').set(conToken(otraEmpresa)));
      expect(empresas.status).toBe(403);
    });
  });

  describe('Integración con el Servicio de Clientes y Activos (RF-12, RNF-09)', () => {
    it('vincula un equipo existente y enriquece el detalle con su garantía', async () => {
      await activos.iniciar();
      const res = await api(
        http.post('/api/v1/tickets').set(conToken(solicitante)).send({
          title: 'Laptop no enciende',
          description: 'La laptop de caja no enciende.',
          activoSerie: 'HP-PB450-TEST01',
        }),
      );
      expect(res.status).toBe(201);
      expect(res.body.data.activoSerie).toBe('HP-PB450-TEST01');
      // el JWT del usuario se propaga al otro servicio
      expect(activos.llamadas[0].auth).toMatch(/^Bearer /);

      const det = await api(http.get(`/api/v1/tickets/${res.body.data.id}`).set(conToken(solicitante)));
      expect(det.body.data.garantia).toMatchObject({ enGarantia: true, fechaFin: '2027-01-10' });
    });

    it('rechaza un equipo que no existe para la empresa (422)', async () => {
      const res = await api(
        http.post('/api/v1/tickets').set(conToken(solicitante)).send({
          title: 'Equipo inexistente',
          description: 'Serie que no está registrada.',
          activoSerie: 'NO-EXISTE-999',
        }),
      );
      expect(res.status).toBe(422);
    });

    it('si el servicio de activos está caído, el ticket se registra igual con advertencia', async () => {
      await activos.detener();
      const res = await api(
        http.post('/api/v1/tickets').set(conToken(solicitante)).send({
          title: 'Monitor parpadea',
          description: 'El monitor parpadea constantemente.',
          activoSerie: 'HP-PB450-TEST01',
        }),
      );
      expect(res.status).toBe(201);
      expect(res.body.meta.advertencias?.[0]).toMatch(/No se pudo verificar/);

      const det = await api(http.get(`/api/v1/tickets/${res.body.data.id}`).set(conToken(solicitante)));
      expect(det.status).toBe(200);
      expect(det.body.data.garantia).toBeNull();
      expect(det.body.meta.advertencias?.length).toBeGreaterThan(0);
    });
  });

  describe('SLA, usuarios, empresas y notificaciones', () => {
    it('el SLA se gestiona solo en /tickets/{id}/sla y el ticket lo muestra como objeto de solo lectura', async () => {
      const t = await http
        .post('/api/v1/tickets')
        .set(conToken(solicitante))
        .send({ title: 'Cambio de clave', description: 'Olvidé mi clave.' });
      const tid = t.body.data.id;
      expect(t.body.data.sla).toBeNull();
      const sin = await api(http.get(`/api/v1/tickets/${tid}/sla`).set(conToken(admin)));
      expect(sin.status).toBe(404);

      const res = await api(
        http
          .put(`/api/v1/tickets/${tid}/sla`)
          .set(conToken(admin))
          .send({ totalMinutos: 480, greenPct: 0.5, yellowPct: 0.3 }),
      );
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ totalMinutos: 480, semaforo: 'verde' });
      expect(new Date(res.body.data.vencimiento).getTime()).toBeGreaterThan(Date.now());

      const leer = await api(http.get(`/api/v1/tickets/${tid}/sla`).set(conToken(solicitante)));
      expect(leer.body.data).toEqual(res.body.data);
      const ticket = await api(http.get(`/api/v1/tickets/${tid}`).set(conToken(admin)));
      expect(ticket.body.data.sla).toEqual(res.body.data);
      expect(ticket.body.data.slaTotalMinutos).toBeUndefined();

      // El SLA no se puede modificar por PATCH /tickets/{id} (propiedad no declarada → 400)
      const patch = await api(
        http
          .patch(`/api/v1/tickets/${tid}`)
          .set(conToken(admin))
          .send({ sla: { totalMinutos: 1 } }),
      );
      expect(patch.status).toBe(400);
    });

    it('CRUD de usuarios sincronizado con Keycloak (alta, cambio, baja y eliminación)', async () => {
      const corta = await api(
        http.post('/api/v1/usuarios').set(conToken(admin)).send({
          username: 'Clave Corta',
          email: 'corta@andina.test',
          password: 'Clave123*',
          role: 'ti',
        }),
      );
      expect(corta.status).toBe(400); // la contraseña temporal debe tener 12 a 64 caracteres

      const crear = await api(
        http.post('/api/v1/usuarios').set(conToken(admin)).send({
          username: 'Nuevo Agente',
          email: 'nuevo.agente@andina.test',
          password: 'Temporal-Agente-2026',
          role: 'ti',
        }),
      );
      expect(crear.status).toBe(201);
      const uid = crear.body.data.id;
      expect(crear.body.data.password).toBeUndefined();
      // La cuenta existe en Keycloak con su usuarioId, empresa, rol, contraseña temporal y TOTP obligatorio
      const cuenta = keycloak.cuentaPorCorreo('nuevo.agente@andina.test');
      expect(cuenta.attributes).toMatchObject({
        usuarioId: [String(uid)],
        empresaId: ['2'],
        empresaRuc: ['20512345678'],
      });
      expect(cuenta.requiredActions).toEqual(['UPDATE_PASSWORD', 'CONFIGURE_TOTP']);
      expect(cuenta.credentials[0]).toMatchObject({ type: 'password', temporary: true });
      expect(keycloak.roles.get(cuenta.id)).toEqual(['ti']);

      const dup = await api(
        http.post('/api/v1/usuarios').set(conToken(admin)).send({
          username: 'Duplicado',
          email: 'nuevo.agente@andina.test',
          password: 'Temporal-Agente-2026',
          role: 'user',
        }),
      );
      expect(dup.status).toBe(409);

      const rol = await api(http.patch(`/api/v1/usuarios/${uid}`).set(conToken(admin)).send({ role: 'user' }));
      expect(rol.body.data.role).toBe('user');
      expect(keycloak.roles.get(cuenta.id)).toEqual(['user']);

      // Baja: la cuenta se deshabilita en Keycloak, se cierran sus sesiones y su token deja de servir (KC-04)
      const tokenNuevo = await token(app, 'nuevo.agente@andina.test');
      expect((await http.get('/api/v1/tickets').set(conToken(tokenNuevo))).status).toBe(200);
      const editar = await api(http.patch(`/api/v1/usuarios/${uid}`).set(conToken(admin)).send({ isActive: false }));
      expect(editar.body.data.isActive).toBe(false);
      expect(keycloak.cuentaPorCorreo('nuevo.agente@andina.test').enabled).toBe(false);
      expect(keycloak.cierresDeSesion).toContain(cuenta.id);
      const tras = await api(http.get('/api/v1/tickets').set(conToken(tokenNuevo)));
      expect(tras.status).toBe(401);

      const ajeno = await api(http.get(`/api/v1/usuarios/${uid}`).set(conToken(otraEmpresa)));
      expect(ajeno.status).toBe(404);

      const borrar = await api(http.delete(`/api/v1/usuarios/${uid}`).set(conToken(admin)));
      expect(borrar.status).toBe(204);
      expect(keycloak.cuentaPorCorreo('nuevo.agente@andina.test')).toBeUndefined();
    });

    it('si Keycloak no responde, el alta se rechaza con 503 y no queda el usuario a medias', async () => {
      keycloak.disponible = false;
      try {
        const res = await api(
          http.post('/api/v1/usuarios').set(conToken(admin)).send({
            username: 'Sin Proveedor',
            email: 'sin.proveedor@andina.test',
            password: 'Temporal-Agente-2026',
            role: 'user',
          }),
        );
        expect(res.status).toBe(503);
      } finally {
        keycloak.disponible = true;
      }
      const lista = await http.get('/api/v1/usuarios?q=Sin Proveedor').set(conToken(admin));
      expect(lista.body.data).toHaveLength(0);
    });

    it('un usuario sin rol admin no gestiona usuarios (403)', async () => {
      const res = await api(
        http.post('/api/v1/usuarios').set(conToken(solicitante)).send({
          username: 'X',
          email: 'x@andina.test',
          password: 'Temporal-Agente-2026',
          role: 'user',
        }),
      );
      expect(res.status).toBe(403);
    });

    it('el super-admi registra una empresa con su administrador (RUC de 11 dígitos)', async () => {
      const mala = await api(
        http
          .post('/api/v1/empresas')
          .set(conToken(superAdmin))
          .send({
            razonSocial: 'Empresa Mala S.A.C.',
            ruc: '2012345678',
            telefono: '014000000',
            correoContacto: 'a@mala.test',
            admin: { username: 'Admin Mala', email: 'admin@mala.test', password: 'Temporal-Admin-2026' },
          }),
      );
      expect([400, 422]).toContain(mala.status);

      const ok = await api(
        http
          .post('/api/v1/empresas')
          .set(conToken(superAdmin))
          .send({
            razonSocial: 'Ferretería El Progreso S.A.C.',
            ruc: '20605678905',
            telefono: '014001122',
            correoContacto: 'contacto@progreso.test',
            admin: { username: 'Admin Progreso', email: 'admin@progreso.test', password: 'Temporal-Admin-2026' },
          }),
      );
      expect(ok.status).toBe(201);
      const kc = keycloak.cuentaPorCorreo('admin@progreso.test');
      expect(kc.attributes.empresaRuc).toEqual(['20605678905']);
      expect(keycloak.roles.get(kc.id)).toEqual(['admin']);
      expect(ok.headers.location).toMatch(/\/api\/v1\/empresas\/\d+$/);
    });

    it('lista y marca como leídas las notificaciones', async () => {
      const lista = await api(http.get('/api/v1/notificaciones').set(conToken(solicitante)));
      expect(lista.status).toBe(200);
      const marcar = await api(http.patch('/api/v1/notificaciones').set(conToken(solicitante)).send({ read: true }));
      expect(marcar.status).toBe(200);
      expect(marcar.body.data).toMatchObject({ read: true, ticketId: null, noLeidas: 0 });
      // Idempotente: repetirlo no cambia nada
      const otra = await api(http.patch('/api/v1/notificaciones').set(conToken(solicitante)).send({ read: true }));
      expect(otra.body.data.actualizadas).toBe(0);
    });

    it('PATCH /notificaciones?ticketId= limita el cambio a un ticket y PATCH /{id} cambia una', async () => {
      const lista = await http.get('/api/v1/notificaciones?limit=100').set(conToken(admin));
      const n = lista.body.data.find((x: any) => x.ticketId);
      const res = await api(
        http.patch(`/api/v1/notificaciones?ticketId=${n.ticketId}`).set(conToken(admin)).send({ read: true }),
      );
      expect(res.body.data).toMatchObject({ read: true, ticketId: n.ticketId });
      const una = await api(http.patch(`/api/v1/notificaciones/${n.id}`).set(conToken(admin)).send({ read: false }));
      expect(una.body.data).toMatchObject({ id: n.id, read: false });
      const ajena = await api(
        http.patch(`/api/v1/notificaciones/${n.id}`).set(conToken(otraEmpresa)).send({ read: true }),
      );
      expect(ajena.status).toBe(404);
    });
  });

  describe('Operación', () => {
    it('expone /health sin autenticación', async () => {
      const res = await api(http.get('/health'));
      expect(res.status).toBe(200);
    });

    it('el prefijo global es /api y la versión va en la URI: sin /api/v1 no hay recurso', async () => {
      for (const ruta of ['/tickets', '/api/tickets', '/v1/tickets']) {
        const res = await http.get(ruta).set(conToken(admin));
        expect(res.status).toBe(404);
      }
      const ok = await http.get('/api/v1/tickets?limit=1').set(conToken(admin));
      expect(ok.status).toBe(200);
    });

    it('PostgreSQL aplica Row Level Security con la cuenta de la aplicación', async () => {
      const salud = await http.get('/health');
      expect(salud.body.info.aislamientoFilas).toMatchObject({ rls: 'activo', usuario: 'danyris_tickets' });

      const db = configuracion().app.baseDatos;
      const pg = new Client({
        host: db.host,
        port: db.puerto,
        user: db.usuario,
        password: db.password,
        database: db.nombre,
      });
      await pg.connect();
      try {
        // Sin contexto de empresa (como una consulta que olvidó el filtro): ninguna fila
        const sin = await pg.query('SELECT count(*)::int AS n FROM ticket');
        expect(sin.rows[0].n).toBe(0);
        // Con la empresa 2 fijada: solo filas de la empresa 2, aunque se pidan todas
        await pg.query("SELECT set_config('app.empresa_id', '2', false)");
        const empresas = await pg.query('SELECT DISTINCT "empresaId" FROM ticket');
        expect(empresas.rows.map((r) => r.empresaId)).toEqual([2]);
        // Tampoco puede insertar un ticket a nombre de otra empresa
        await expect(
          pg.query(`INSERT INTO ticket (title, description, status, prioridad, categoria, tipo, "empresaId", "creatorId")
                    VALUES ('x','x','no iniciado','media','OTROS','incidencia',3,1)`),
        ).rejects.toThrow(/row-level security/);
      } finally {
        await pg.end();
      }
    });

    it('el historial de auditoría es inmutable incluso para el administrador de la base', async () => {
      const db = configuracion().app.baseDatos;
      const pg = new Client({
        host: db.host,
        port: db.puerto,
        user: db.admin!.usuario,
        password: db.admin!.password,
        database: db.nombre,
      });
      await pg.connect();
      try {
        const antes = (await pg.query('SELECT count(*)::int AS n FROM ticket_history')).rows[0].n;
        expect(antes).toBeGreaterThan(0);
        await expect(
          pg.query('DELETE FROM ticket_history WHERE id = (SELECT min(id) FROM ticket_history)'),
        ).rejects.toThrow(/DANYRIS-AUDITORIA/);
        await expect(pg.query("UPDATE ticket_history SET mensaje = 'alterado'")).rejects.toThrow(/DANYRIS-AUDITORIA/);
        await expect(pg.query('TRUNCATE ticket_history CASCADE')).rejects.toThrow(/DANYRIS-AUDITORIA/);
        expect((await pg.query('SELECT count(*)::int AS n FROM ticket_history')).rows[0].n).toBe(antes);
        // Única modificación admitida: quitar el responsable cuando se elimina su cuenta (ON DELETE SET NULL)
        await pg.query('BEGIN');
        await pg.query(
          'UPDATE ticket_history SET "actualizadoPorId" = NULL WHERE id = (SELECT min(id) FROM ticket_history)',
        );
        await pg.query('ROLLBACK');
      } finally {
        await pg.end();
      }
    });

    it('responde 404 con problem+json en rutas inexistentes', async () => {
      const res = await http.get('/api/v1/no-existe').set(conToken(admin));
      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toContain('application/problem+json');
    });

    it('propaga el X-Request-Id enviado por el consumidor', async () => {
      const res = await http
        .get('/api/v1/tickets?limit=1')
        .set(conToken(admin))
        .set('X-Request-Id', 'prueba-correlacion-123');
      expect(res.headers['x-request-id']).toBe('prueba-correlacion-123');
    });
  });
});
