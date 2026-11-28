import { aGrafo, vigenteEn } from './mapeo';

const base = {
  empresa: { id: 2, ruc: '20512345678', razonSocial: 'Comercial "Andina"' },
  clientes: [{ ruc: '20512345678', razonSocial: 'Comercial Andina' }],
  proveedores: [{ ruc: '20100123456', razonSocial: 'Tech Perú' }],
  activos: [
    {
      serie: 'A 1/2',
      tipo: 'LAPTOP',
      marca: 'HP',
      modelo: 'X',
      clienteRuc: '20512345678',
      proveedorRuc: '20100123456',
      fechaVenta: '2026-01-01',
    },
  ],
  servicios: [],
  garantias: [
    {
      id: 7,
      activoSerie: 'A 1/2',
      servicioCodigo: null,
      origen: 'VENTA',
      fechaInicio: '2026-01-01',
      fechaFin: '2026-12-31',
    },
  ],
};
const ticket = (id: number, tipo: string, createdAt: string) => ({
  id,
  title: `T${id}\nlínea`,
  status: 'en proceso',
  prioridad: 'alta',
  categoria: 'HARDWARE',
  tipo,
  empresaId: 2,
  createdAt,
  updatedAt: createdAt,
  activoSerie: 'A 1/2',
});

describe('Mapeo de la API a RDF', () => {
  it('genera URI codificadas, escapa literales y une la empresa con su ficha de cliente', () => {
    const { grafo } = aGrafo({ ...base, tickets: [ticket(1, 'incidencia', '2026-06-01T10:00:00Z')] });
    const nt = grafo.serializar();
    expect(nt).toContain('<https://danyris.test/activos/A%201%2F2> <https://schema.org/serialNumber> "A 1/2" .');
    expect(nt).toContain('"Comercial \\"Andina\\""@es');
    expect(nt).toContain('"T1\\nlínea"@es');
    expect(nt).toContain(
      '<https://danyris.test/empresas/2> <https://danyris.test/ontologia#esCliente> <https://danyris.test/clientes/20512345678> .',
    );
    expect(nt).toContain('<https://danyris.test/ontologia/conceptos/en-proceso>');
  });

  it('infiere solicitud de garantía solo para incidencias con garantía vigente en la fecha del ticket', () => {
    const { grafo, inferidas } = aGrafo({
      ...base,
      tickets: [
        ticket(1, 'incidencia', '2026-06-01T10:00:00Z'),
        ticket(2, 'incidencia', '2027-02-01T10:00:00Z'),
        ticket(3, 'requerimiento', '2026-06-01T10:00:00Z'),
      ],
    });
    expect(inferidas).toBe(1);
    const nt = grafo.serializar();
    expect(nt).toContain(
      '<https://danyris.test/tickets/1> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <https://danyris.test/ontologia#SolicitudDeGarantia> .',
    );
    expect(nt).not.toContain(
      '<https://danyris.test/tickets/2> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <https://danyris.test/ontologia#SolicitudDeGarantia>',
    );
    expect(vigenteEn({ fechaInicio: '2026-01-01', fechaFin: '2026-12-31' }, '2026-12-31')).toBe(true);
  });
});
