import { ConfigService } from '@nestjs/config';
import { SparqlClient } from './sparql.client';

describe('SparqlClient: clasificación de fallas', () => {
  const fetchOriginal = global.fetch;
  afterEach(() => { global.fetch = fetchOriginal; jest.restoreAllMocks(); });

  const crear = () => new SparqlClient({
    get: () => ({ sparql: { url: 'http://almacen', timeoutMs: 1000, reintentos: 0, umbralFallas: 2, enfriamientoMs: 30000 } }),
  } as unknown as ConfigService);

  it('propaga rechazos 400 sin abrir el circuito ni reintentar', async () => {
    const fetchMock = jest.fn().mockImplementation(async () => new Response('consulta inválida', { status: 400 }));
    global.fetch = fetchMock;
    const cliente = crear();
    for (let i = 0; i < 3; i++) {
      await expect(cliente.consultaLibre('SELECT * WHERE {?s ?p ?o}', [])).rejects.toMatchObject({ status: 422 });
      expect(cliente.circuito.estado).toBe('cerrado');
    }
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('sigue abriendo el circuito ante fallas 503', async () => {
    const fetchMock = jest.fn().mockImplementation(async () => new Response('', { status: 503 }));
    global.fetch = fetchMock;
    const cliente = crear();
    for (let i = 0; i < 2; i++) {
      await expect(cliente.consultaLibre('SELECT * WHERE {?s ?p ?o}', [])).rejects.toMatchObject({ status: 503 });
    }
    expect(cliente.circuito.estado).toBe('abierto');
    await expect(cliente.consultaLibre('SELECT * WHERE {?s ?p ?o}', [])).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
