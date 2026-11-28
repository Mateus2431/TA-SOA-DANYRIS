import { evaluarTransicion } from './transiciones';

describe('Máquina de estados del ticket (RF-05)', () => {
  it.each([
    ['asignado', 'en proceso'],
    ['en proceso', 'resuelto'],
    ['resuelto', 'en proceso'],
  ] as const)('permite %s → %s', (desde, hacia) => {
    expect(evaluarTransicion(desde, hacia).permitida).toBe(true);
  });

  it('no permite completar con PATCH /estado: se completa con la conformidad del solicitante', () => {
    const r = evaluarTransicion('resuelto', 'completado');
    expect(r).toEqual({ permitida: false, motivo: expect.stringContaining('conformidad') });
  });

  it.each([
    ['no iniciado', 'completado'],
    ['no iniciado', 'en proceso'],
    ['asignado', 'resuelto'],
    ['en proceso', 'completado'],
    ['completado', 'en proceso'],
    ['en proceso', 'no iniciado'],
  ] as const)('rechaza %s → %s', (desde, hacia) => {
    expect(evaluarTransicion(desde, hacia).permitida).toBe(false);
  });

  it('no permite llegar a "asignado" manualmente', () => {
    const r = evaluarTransicion('no iniciado', 'asignado');
    expect(r).toEqual({ permitida: false, motivo: expect.stringContaining('asignacion') });
  });

  it('rechaza transición al mismo estado', () => {
    expect(evaluarTransicion('en proceso', 'en proceso').permitida).toBe(false);
  });
});
