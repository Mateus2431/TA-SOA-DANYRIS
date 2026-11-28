/**
 * Interruptor de circuito (RNF-10, resiliencia): tras `umbral` fallas seguidas deja de llamar al almacén
 * RDF durante `enfriamientoMs` (circuito abierto) y responde de inmediato con 503. Pasado ese tiempo deja
 * pasar una sola llamada de prueba (semiabierto): si funciona se cierra; si falla vuelve a abrirse.
 */
export type EstadoCircuito = 'cerrado' | 'abierto' | 'semiabierto';

export class CircuitoAbierto extends Error {
  constructor(public readonly reintentarEnMs: number) {
    super('circuito abierto');
  }
}

export class Circuito {
  private fallas = 0;
  private abiertoHasta = 0;
  private pruebaEnCurso = false;
  ultimaFalla?: string;

  constructor(
    private readonly umbral: number,
    private readonly enfriamientoMs: number,
    private readonly reloj: () => number = Date.now,
  ) {}

  get estado(): EstadoCircuito {
    if (this.fallas < this.umbral) return 'cerrado';
    return this.reloj() < this.abiertoHasta ? 'abierto' : 'semiabierto';
  }

  async ejecutar<T>(fn: () => Promise<T>): Promise<T> {
    const estado = this.estado;
    if (estado === 'abierto' || (estado === 'semiabierto' && this.pruebaEnCurso)) {
      throw new CircuitoAbierto(Math.max(0, this.abiertoHasta - this.reloj()));
    }
    this.pruebaEnCurso = estado === 'semiabierto';
    try {
      const r = await fn();
      this.fallas = 0;
      return r;
    } catch (e) {
      this.fallas += 1;
      this.ultimaFalla = (e as Error).message;
      if (this.fallas >= this.umbral) this.abiertoHasta = this.reloj() + this.enfriamientoMs;
      throw e;
    } finally {
      this.pruebaEnCurso = false;
    }
  }
}
