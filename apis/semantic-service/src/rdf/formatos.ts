import { defaultGraph, Store } from 'oxigraph';
import { NS } from './vocabulario';

/** Formatos RDF que entrega el servicio (negociación de contenido por la cabecera Accept). */
export const FORMATOS = {
  turtle: 'text/turtle',
  jsonld: 'application/ld+json',
  ntriples: 'application/n-triples',
} as const;
export type Formato = keyof typeof FORMATOS;

export function formatoPedido(accept: string | undefined, porDefecto: Formato = 'turtle'): Formato {
  const a = (accept ?? '').toLowerCase();
  if (a.includes('application/ld+json') || a.includes('application/json')) return 'jsonld';
  if (a.includes('application/n-triples')) return 'ntriples';
  if (a.includes('text/turtle')) return 'turtle';
  return porDefecto;
}

/** Convierte RDF (Turtle o N-Triples) al formato pedido usando Oxigraph. */
export function convertir(rdf: string, origen: 'text/turtle' | 'application/n-triples', destino: Formato): string {
  if (destino === 'ntriples' && origen === 'application/n-triples') return rdf;
  const s = new Store();
  s.load(rdf, { format: origen });
  return s.dump({ format: FORMATOS[destino], from_graph_name: defaultGraph(), prefixes: { ...NS } } as never);
}
