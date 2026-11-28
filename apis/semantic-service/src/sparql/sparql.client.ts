import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Problemas } from '../common/problema';
import type { Configuracion } from '../config/configuracion';
import { PREFIJOS } from '../rdf/vocabulario';
import { Circuito, CircuitoAbierto } from './circuito';

export interface ResultadosSparql {
  head: { vars?: string[] };
  results?: { bindings: Record<string, { type: string; value: string; datatype?: string; 'xml:lang'?: string }>[] };
  boolean?: boolean;
}

/** Error del almacén que no debe reintentarse (consulta mal formada, 4xx). */
class ErrorDefinitivo extends Error {}

const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Cliente del protocolo SPARQL 1.1 (consulta, actualización y Graph Store) contra Apache Jena Fuseki.
 * Resiliencia (RNF-10): tiempo límite por llamada, reintentos con espera exponencial solo para lecturas
 * y fallas transitorias, e interruptor de circuito compartido.
 */
@Injectable()
export class SparqlClient {
  private readonly logger = new Logger('SPARQL');
  private readonly cfg: Configuracion['sparql'];
  readonly circuito: Circuito;

  constructor(config: ConfigService) {
    this.cfg = config.get<Configuracion>('app')!.sparql;
    this.circuito = new Circuito(this.cfg.umbralFallas, this.cfg.enfriamientoMs);
  }

  private async llamar(ruta: string, init: RequestInit, reintentos: number): Promise<Response> {
    try {
      const respuesta = await this.circuito.ejecutar(async () => {
        let ultimo: Error | undefined;
        for (let i = 0; i <= reintentos; i++) {
          if (i > 0) await esperar(200 * 2 ** (i - 1));
          try {
            const r = await fetch(`${this.cfg.url}${ruta}`, {
              ...init,
              signal: AbortSignal.timeout(this.cfg.timeoutMs),
            });
            if (r.status >= 500) throw new Error(`el almacén respondió ${r.status}`);
            // Una respuesta 4xx acredita que el almacén respondió; se procesa fuera del circuito.
            return r;
          } catch (e) {
            if (e instanceof ErrorDefinitivo) throw e;
            ultimo = e as Error;
          }
        }
        throw ultimo ?? new Error('sin respuesta');
      });
      if (!respuesta.ok) {
        throw new ErrorDefinitivo(`${respuesta.status}: ${(await respuesta.text()).slice(0, 300)}`);
      }
      return respuesta;
    } catch (e) {
      if (e instanceof ErrorDefinitivo) {
        // La falla fue de la consulta, no del almacén: no debe abrir el circuito.
        throw Problemas.noProcesable(`La consulta SPARQL fue rechazada por el almacén: ${e.message}`);
      }
      if (e instanceof CircuitoAbierto) {
        throw Problemas.servicioNoDisponible(
          `El grafo de conocimiento no está disponible (circuito abierto); reintente en ${Math.ceil(e.reintentarEnMs / 1000)} s.`,
        );
      }
      this.logger.warn(`Almacén RDF no disponible: ${(e as Error).message}`);
      throw Problemas.servicioNoDisponible('El grafo de conocimiento no está disponible en este momento.');
    }
  }

  /** SELECT/ASK. `grafos` define el grafo por defecto de la consulta (FROM), siempre el de la empresa + ontología. */
  async consultar(consulta: string, grafos: string[]): Promise<ResultadosSparql> {
    const r = await this.llamar(
      '/query',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/sparql-query', Accept: 'application/sparql-results+json' },
        body: conDataset(consulta, grafos),
      },
      this.cfg.reintentos,
    );
    return (await r.json()) as ResultadosSparql;
  }

  /** CONSTRUCT: devuelve N-Triples. */
  async construir(consulta: string, grafos: string[]): Promise<string> {
    const r = await this.llamar(
      '/query',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/sparql-query', Accept: 'application/n-triples' },
        body: conDataset(consulta, grafos),
      },
      this.cfg.reintentos,
    );
    return r.text();
  }

  /**
   * Consulta libre (solo lectura): el conjunto de datos se fija con el protocolo (default-graph-uri), no con
   * la consulta, así el usuario no puede leer grafos de otras empresas.
   */
  async consultaLibre(consulta: string, grafos: string[]): Promise<ResultadosSparql> {
    const params = new URLSearchParams();
    for (const g of grafos) params.append('default-graph-uri', g);
    const r = await this.llamar(
      `/query?${params}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/sparql-query', Accept: 'application/sparql-results+json' },
        body: consulta,
      },
      0,
    );
    return (await r.json()) as ResultadosSparql;
  }

  /** Reemplaza un grafo completo (SPARQL Graph Store: PUT) — operación idempotente. */
  async reemplazarGrafo(grafo: string, nTriples: string) {
    await this.llamar(
      `/data?graph=${encodeURIComponent(grafo)}`,
      { method: 'PUT', headers: { 'Content-Type': 'application/n-triples' }, body: nTriples },
      0,
    );
  }

  /** Carga un grafo en Turtle (ontología). */
  async reemplazarGrafoTurtle(grafo: string, turtle: string) {
    await this.llamar(
      `/data?graph=${encodeURIComponent(grafo)}`,
      { method: 'PUT', headers: { 'Content-Type': 'text/turtle' }, body: turtle },
      0,
    );
  }

  /** Disponibilidad del almacén (para /health), sin pasar por el circuito. */
  async ping() {
    const t0 = Date.now();
    try {
      const r = await fetch(`${this.cfg.url}/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/sparql-query', Accept: 'application/sparql-results+json' },
        body: 'ASK {}',
        signal: AbortSignal.timeout(1500),
      });
      return { ok: r.ok, latenciaMs: Date.now() - t0 };
    } catch {
      return { ok: false, latenciaMs: Date.now() - t0 };
    }
  }
}

/** Antepone los prefijos y define el conjunto de datos con FROM (después de la cláusula de proyección). */
export function conDataset(consulta: string, grafos: string[]) {
  const from = grafos.map((g) => `FROM <${g}>`).join('\n');
  const q = consulta.trim();
  // Inserta los FROM antes del primer WHERE de nivel superior.
  const i = q.search(/\bWHERE\s*\{/i);
  return `${PREFIJOS}\n${i >= 0 ? `${q.slice(0, i)}${from}\n${q.slice(i)}` : q}`;
}
