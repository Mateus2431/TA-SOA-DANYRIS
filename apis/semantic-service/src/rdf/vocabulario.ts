/**
 * URI de los recursos y vocabularios (Avance 8). Las URI de datos siguen el árbol de la API REST:
 *   https://danyris.test/tickets/{id}      https://danyris.test/activos/{serie}
 *   https://danyris.test/clientes/{ruc}    https://danyris.test/proveedores/{ruc}
 *   https://danyris.test/servicios/{codigo} https://danyris.test/garantias/{id}
 *   https://danyris.test/empresas/{id}     https://danyris.test/usuarios/{id}
 * Cada empresa tiene su propio grafo con nombre (aislamiento multiempresa): https://danyris.test/grafos/empresas/{id}
 */
export const BASE = 'https://danyris.test';

export const NS = {
  dny: `${BASE}/ontologia#`,
  dnyc: `${BASE}/ontologia/conceptos/`,
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  owl: 'http://www.w3.org/2002/07/owl#',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  skos: 'http://www.w3.org/2004/02/skos/core#',
  schema: 'https://schema.org/',
  foaf: 'http://xmlns.com/foaf/0.1/',
  dcterms: 'http://purl.org/dc/terms/',
} as const;

/** Prefijos SPARQL comunes a todas las consultas. */
export const PREFIJOS = Object.entries(NS)
  .map(([p, u]) => `PREFIX ${p}: <${u}>`)
  .join('\n');

const seg = (v: string | number) => encodeURIComponent(String(v));

export const URI = {
  ticket: (id: number | string) => `${BASE}/tickets/${seg(id)}`,
  activo: (serie: string) => `${BASE}/activos/${seg(serie)}`,
  cliente: (ruc: string) => `${BASE}/clientes/${seg(ruc)}`,
  proveedor: (ruc: string) => `${BASE}/proveedores/${seg(ruc)}`,
  servicio: (codigo: string) => `${BASE}/servicios/${seg(codigo)}`,
  garantia: (id: number | string) => `${BASE}/garantias/${seg(id)}`,
  empresa: (id: number | string) => `${BASE}/empresas/${seg(id)}`,
  usuario: (id: number | string) => `${BASE}/usuarios/${seg(id)}`,
  concepto: (valor: string) => `${NS.dnyc}${seg(valor.replace(/\s+/g, '-'))}`,
  grafoEmpresa: (id: number | string) => `${BASE}/grafos/empresas/${seg(id)}`,
  grafoOntologia: `${BASE}/grafos/ontologia`,
  ontologia: `${BASE}/ontologia`,
};

/** Clase de la ontología para cada tipo de ticket de la API. */
export const CLASE_POR_TIPO: Record<string, string> = {
  incidencia: `${NS.dny}Incidencia`,
  requerimiento: `${NS.dny}Requerimiento`,
  consulta: `${NS.dny}Consulta`,
};

/** Solo se aceptan URI del propio dominio (sin espacios, comillas ni signos que alteren la consulta). */
export const esUriDanyris = (u: string) => /^https:\/\/danyris\.test\/[A-Za-z0-9._~%\-/#]{1,200}$/.test(u);

/** Literal SPARQL seguro (escapa comillas, barras y saltos de línea). */
export function literal(texto: string) {
  return `"${texto.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`;
}
