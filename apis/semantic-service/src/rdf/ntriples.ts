import { NS } from './vocabulario';

/** Término RDF mínimo para generar N-Triples (formato línea a línea, sin ambigüedades al escapar). */
export type Termino = { uri: string } | { valor: string; tipo?: string; idioma?: string };

export const u = (uri: string): Termino => ({ uri });
export const texto = (valor: string, idioma = 'es'): Termino => ({ valor, idioma });
export const fechaHora = (iso: string): Termino => ({ valor: new Date(iso).toISOString(), tipo: `${NS.xsd}dateTime` });
export const fecha = (iso: string): Termino => ({ valor: iso.slice(0, 10), tipo: `${NS.xsd}date` });
export const booleano = (v: boolean): Termino => ({ valor: String(v), tipo: `${NS.xsd}boolean` });
export const entero = (v: number): Termino => ({ valor: String(Math.trunc(v)), tipo: `${NS.xsd}integer` });
export const cadena = (valor: string): Termino => ({ valor });

const escapar = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t');

const iri = (x: string) => {
  if (/[\s<>"{}|^`\\]/.test(x)) throw new Error(`IRI inválida: ${x}`);
  return `<${x}>`;
};

function termino(t: Termino) {
  if ('uri' in t) return iri(t.uri);
  const base = `"${escapar(t.valor)}"`;
  if (t.idioma) return `${base}@${t.idioma}`;
  if (t.tipo) return `${base}^^${iri(t.tipo)}`;
  return base;
}

/** Acumula tripletas sin duplicados y las serializa como N-Triples. */
export class Grafo {
  private readonly lineas = new Set<string>();

  agregar(s: string, p: string, o: Termino | null | undefined) {
    if (!o || ('valor' in o && (o.valor === undefined || o.valor === null || o.valor === ''))) return this;
    this.lineas.add(`${iri(s)} ${iri(p)} ${termino(o)} .`);
    return this;
  }

  tipo(s: string, clase: string) {
    return this.agregar(s, `${NS.rdf}type`, u(clase));
  }

  get tamano() {
    return this.lineas.size;
  }

  serializar() {
    return [...this.lineas].join('\n') + '\n';
  }
}
