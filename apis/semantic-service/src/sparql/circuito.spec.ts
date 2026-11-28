import { Circuito, CircuitoAbierto } from './circuito';

describe('Circuito (interruptor de circuito)', () => {
  let ahora = 0;
  const c = () => new Circuito(2, 1000, () => ahora);
  const falla = () => Promise.reject(new Error('caído'));

  it('se abre tras el umbral de fallas y rechaza sin llamar', async () => {
    const x = c();
    await expect(x.ejecutar(falla)).rejects.toThrow('caído');
    expect(x.estado).toBe('cerrado');
    await expect(x.ejecutar(falla)).rejects.toThrow('caído');
    expect(x.estado).toBe('abierto');
    const fn = jest.fn().mockResolvedValue(1);
    await expect(x.ejecutar(fn)).rejects.toBeInstanceOf(CircuitoAbierto);
    expect(fn).not.toHaveBeenCalled();
  });

  it('tras el enfriamiento deja pasar una prueba: si funciona se cierra, si falla se reabre', async () => {
    const x = c();
    await x.ejecutar(falla).catch(() => undefined);
    await x.ejecutar(falla).catch(() => undefined);
    ahora += 1001;
    expect(x.estado).toBe('semiabierto');
    await x.ejecutar(falla).catch(() => undefined);
    expect(x.estado).toBe('abierto');
    ahora += 1001;
    await expect(x.ejecutar(() => Promise.resolve('ok'))).resolves.toBe('ok');
    expect(x.estado).toBe('cerrado');
  });
});
