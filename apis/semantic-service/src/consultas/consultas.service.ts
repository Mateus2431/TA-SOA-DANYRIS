import { Injectable, Logger } from '@nestjs/common';
import type { UsuarioActual } from '../auth/usuario-actual';
import { Problemas } from '../common/problema';
import { vigenteEn } from '../rdf/mapeo';
import { esUriDanyris, literal, PREFIJOS, URI } from '../rdf/vocabulario';
import { FuentesClient } from '../sincronizacion/fuentes.client';
import { ResultadosSparql, SparqlClient } from '../sparql/sparql.client';

type Fila = Record<string, string | number | boolean | null>;

/** Convierte resultados SPARQL JSON en objetos simples (números y booleanos tipados). */
export function filas(r: ResultadosSparql): Fila[] {
  return (r.results?.bindings ?? []).map((b) =>
    Object.fromEntries(
      Object.entries(b).map(([k, v]) => {
        const tipo = v.datatype ?? '';
        if (/#(integer|decimal|double|float|long|int)$/.test(tipo)) return [k, Number(v.value)];
        if (tipo.endsWith('#boolean')) return [k, v.value === 'true'];
        return [k, v.value];
      }),
    ),
  );
}

const SERIE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/;
const TERMINO = /^[\p{L}\p{N} ._-]{2,60}$/u;

/**
 * Consultas SPARQL del grafo de conocimiento (Avance 9), expuestas como recursos REST. Todas se ejecutan
 * sobre el grafo de la empresa del usuario más la ontología (FROM), nunca sobre el de otra empresa; los
 * parámetros se validan y se insertan como literales o URI escapados (sin inyección de SPARQL).
 */
@Injectable()
export class ConsultasService {
  private readonly logger = new Logger('Consultas');

  constructor(
    private readonly sparql: SparqlClient,
    private readonly fuentes: FuentesClient,
  ) {}

  private grafos(u: UsuarioActual) {
    if (!u.empresaId) throw Problemas.noProcesable('Su usuario no tiene una empresa asociada.');
    return [URI.grafoEmpresa(u.empresaId), URI.grafoOntologia];
  }

  private async select(u: UsuarioActual, consulta: string) {
    return filas(await this.sparql.consultar(consulta, this.grafos(u)));
  }

  /** Q1 · Tickets por concepto, usando etiquetas, sinónimos (skos:altLabel), equivalencias y subclases. */
  async buscarPorConcepto(u: UsuarioActual, termino: string, estado?: string) {
    if (!TERMINO.test(termino))
      throw Problemas.validacion('El concepto debe tener entre 2 y 60 letras, números o espacios.', [
        { campo: 'concepto', mensaje: 'formato inválido' },
      ]);
    if (estado && !TERMINO.test(estado))
      throw Problemas.validacion('Estado inválido.', [{ campo: 'estado', mensaje: 'formato inválido' }]);
    const clases = await this.select(
      u,
      `SELECT DISTINCT ?clase ?etiqueta WHERE {
         ?c (rdfs:label|skos:altLabel|skos:prefLabel) ?l .
         FILTER(LCASE(STR(?l)) = LCASE(${literal(termino)}))
         ?c (owl:equivalentClass|^owl:equivalentClass)* ?eq .
         ?clase rdfs:subClassOf* ?eq .
         ?clase a owl:Class .
         OPTIONAL { ?clase rdfs:label ?etiqueta FILTER(LANG(?etiqueta) = "es") }
       }`,
    );
    if (clases.length === 0) return { concepto: termino, clases: [], tickets: [] };
    const valores = clases.map((c) => `<${c.clase}>`).join(' ');
    const tickets = await this.select(
      u,
      `SELECT ?ticket ?id ?titulo ?estado ?prioridad ?registrado (GROUP_CONCAT(DISTINCT ?tipoEtiqueta; separator=", ") AS ?tipos) WHERE {
         VALUES ?clase { ${valores} }
         ?ticket a ?clase ; a dny:Ticket ; dcterms:identifier ?id ; dcterms:title ?titulo ;
                 dny:estado/skos:prefLabel ?estado ; dny:prioridad/skos:prefLabel ?prioridad ; dny:registradoEn ?registrado .
         ?ticket a ?tipo . ?tipo rdfs:label ?tipoEtiqueta . FILTER(?tipo != dny:Ticket)
         ${estado ? `FILTER(LCASE(STR(?estado)) = LCASE(${literal(estado)}))` : ''}
       } GROUP BY ?ticket ?id ?titulo ?estado ?prioridad ?registrado ORDER BY DESC(?registrado) LIMIT 200`,
    );
    return { concepto: termino, clases: clases.map((c) => ({ uri: c.clase, etiqueta: c.etiqueta ?? null })), tickets };
  }

  /** Q2 · Historial de un activo: ficha, garantías y tickets en orden cronológico. */
  async historialActivo(u: UsuarioActual, serie: string) {
    if (!SERIE.test(serie))
      throw Problemas.validacion('Número de serie inválido.', [{ campo: 'serie', mensaje: 'formato inválido' }]);
    const a = `<${URI.activo(serie)}>`;
    const [ficha] = await this.select(
      u,
      `SELECT ?serie ?marca ?modelo ?tipo ?fechaVenta ?cliente ?clienteNombre ?proveedor ?proveedorNombre WHERE {
         ${a} a dny:Activo ; schema:serialNumber ?serie ; schema:brand ?marca ; schema:model ?modelo ; dny:tipoActivo ?tipo .
         OPTIONAL { ${a} dny:fechaVenta ?fechaVenta }
         OPTIONAL { ${a} dny:cliente ?cliente . OPTIONAL { ?cliente schema:name ?clienteNombre } }
         OPTIONAL { ${a} dny:proveedor ?proveedor . OPTIONAL { ?proveedor schema:name ?proveedorNombre } }
       }`,
    );
    if (!ficha)
      throw Problemas.noEncontrado(`El activo ${serie} no está en el grafo de su empresa (¿falta sincronizar?).`);
    const garantias = await this.select(
      u,
      `SELECT ?garantia ?origen ?desde ?hasta WHERE { ${a} dny:tieneGarantia ?garantia . ?garantia dny:origenGarantia ?origen ; dny:vigenteDesde ?desde ; dny:vigenteHasta ?hasta } ORDER BY ?desde`,
    );
    const tickets = await this.select(
      u,
      `SELECT ?ticket ?id ?titulo ?estado ?registrado ?enGarantia WHERE {
         ?ticket dny:sobreActivo ${a} ; dcterms:identifier ?id ; dcterms:title ?titulo ; dny:estado/skos:prefLabel ?estado ; dny:registradoEn ?registrado .
         BIND(EXISTS { ?ticket a dny:SolicitudDeGarantia } AS ?enGarantia)
       } ORDER BY ?registrado`,
    );
    const hoy = new Date().toISOString().slice(0, 10);
    return {
      activo: { uri: URI.activo(serie), ...ficha },
      garantias: garantias.map((g) => ({
        ...g,
        vigenteHoy: vigenteEn({ fechaInicio: String(g.desde), fechaFin: String(g.hasta) }, hoy),
      })),
      tickets,
    };
  }

  /** Q3 · Incidencias reclamables al proveedor: el activo tenía garantía vigente en la fecha del ticket. */
  reclamables(u: UsuarioActual) {
    return this.select(
      u,
      `SELECT ?ticket ?id ?titulo ?estado ?registrado ?activo ?serie ?proveedor ?proveedorNombre ?garantia ?vigenteHasta WHERE {
         ?ticket a dny:SolicitudDeGarantia ; dcterms:identifier ?id ; dcterms:title ?titulo ; dny:estado/skos:prefLabel ?estado ;
                 dny:registradoEn ?registrado ; dny:sobreActivo ?activo ; dny:garantiaAplicable ?garantia .
         ?activo schema:serialNumber ?serie .
         ?garantia dny:vigenteHasta ?vigenteHasta .
         OPTIONAL { ?activo dny:proveedor ?proveedor . OPTIONAL { ?proveedor schema:name ?proveedorNombre } }
       } ORDER BY DESC(?registrado)`,
    );
  }

  /** Q4 · Por proveedor: activos vendidos, incidencias y cuántas estaban en garantía (agregación). */
  incidenciasPorProveedor(u: UsuarioActual) {
    return this.select(
      u,
      `SELECT ?proveedor ?nombre (COUNT(DISTINCT ?activo) AS ?activos) (COUNT(DISTINCT ?incidencia) AS ?incidencias)
              (COUNT(DISTINCT ?enGarantia) AS ?enGarantia) WHERE {
         ?proveedor a dny:Proveedor ; schema:name ?nombre .
         OPTIONAL { ?activo dny:proveedor ?proveedor .
           OPTIONAL { ?incidencia dny:sobreActivo ?activo ; a dny:Incidencia .
             OPTIONAL { ?incidencia a dny:SolicitudDeGarantia . BIND(?incidencia AS ?enGarantia) } } }
       } GROUP BY ?proveedor ?nombre ORDER BY DESC(?incidencias) ?nombre`,
    );
  }

  /** Q5 · Tickets similares: mismo activo (3), mismo modelo (2) o misma categoría (1). */
  similares(u: UsuarioActual, id: number) {
    const t = `<${URI.ticket(id)}>`;
    return this.select(
      u,
      `SELECT ?ticket ?id ?titulo ?estado (SUM(?peso) AS ?puntaje) (GROUP_CONCAT(DISTINCT ?motivo; separator=", ") AS ?motivos) WHERE {
         { ${t} dny:sobreActivo ?a . ?ticket dny:sobreActivo ?a . BIND(3 AS ?peso) BIND("mismo activo" AS ?motivo) }
         UNION { ${t} dny:sobreActivo/schema:model ?m . ?ticket dny:sobreActivo/schema:model ?m . BIND(2 AS ?peso) BIND("mismo modelo" AS ?motivo) }
         UNION { ${t} dny:categoria ?c . ?ticket dny:categoria ?c . BIND(1 AS ?peso) BIND("misma categoría" AS ?motivo) }
         FILTER(?ticket != ${t})
         ?ticket dcterms:identifier ?id ; dcterms:title ?titulo ; dny:estado/skos:prefLabel ?estado .
       } GROUP BY ?ticket ?id ?titulo ?estado ORDER BY DESC(?puntaje) DESC(?id) LIMIT 10`,
    );
  }

  /** Q6 · Cantidad de recursos por clase de la ontología y tamaño del grafo. */
  async estadisticas(u: UsuarioActual) {
    const porClase = await this.select(
      u,
      `SELECT ?clase ?etiqueta (COUNT(DISTINCT ?r) AS ?recursos) WHERE {
         ?r a ?clase . ?clase a owl:Class .
         FILTER(STRSTARTS(STR(?clase), "https://danyris.test/ontologia#"))
         OPTIONAL { ?clase rdfs:label ?etiqueta }
       } GROUP BY ?clase ?etiqueta ORDER BY DESC(?recursos)`,
    );
    const [total] = await this.select(u, `SELECT (COUNT(*) AS ?tripletas) WHERE { ?s ?p ?o }`);
    return { tripletas: total?.tripletas ?? 0, porClase };
  }

  /**
   * Q7 · Enriquecimiento del ticket (RF-15): activo, cliente, proveedor, garantía aplicable y otros tickets
   * abiertos del mismo equipo. Si el grafo no está disponible se degrada a las API REST (datos básicos).
   */
  async contexto(u: UsuarioActual, id: number) {
    try {
      return await this.contextoDesdeGrafo(u, id);
    } catch (e) {
      const estado = (e as { getStatus?: () => number }).getStatus?.();
      if (estado !== 503) throw e;
      this.logger.warn(`Contexto del ticket ${id} desde las API (grafo no disponible).`);
      return this.contextoDesdeApi(u, id);
    }
  }

  private async contextoDesdeGrafo(u: UsuarioActual, id: number) {
    const t = `<${URI.ticket(id)}>`;
    const [base] = await this.select(
      u,
      `SELECT ?titulo ?estado ?registrado ?activo ?serie ?marca ?modelo ?cliente ?clienteNombre ?proveedor ?proveedorNombre ?garantia ?vigenteHasta ?esGarantia WHERE {
         ${t} a dny:Ticket ; dcterms:title ?titulo ; dny:estado/skos:prefLabel ?estado ; dny:registradoEn ?registrado .
         OPTIONAL { ${t} dny:sobreActivo ?activo . ?activo schema:serialNumber ?serie ; schema:brand ?marca ; schema:model ?modelo .
           OPTIONAL { ?activo dny:cliente ?cliente . OPTIONAL { ?cliente schema:name ?clienteNombre } }
           OPTIONAL { ?activo dny:proveedor ?proveedor . OPTIONAL { ?proveedor schema:name ?proveedorNombre } } }
         OPTIONAL { ${t} dny:garantiaAplicable ?garantia . ?garantia dny:vigenteHasta ?vigenteHasta }
         BIND(EXISTS { ${t} a dny:SolicitudDeGarantia } AS ?esGarantia)
       } LIMIT 1`,
    );
    if (!base) throw Problemas.noEncontrado(`El ticket ${id} no está en el grafo de su empresa (sincronice el grafo).`);
    const clases = await this.select(
      u,
      `SELECT ?etiqueta WHERE { ${t} a ?c . ?c rdfs:label ?etiqueta . FILTER(LANG(?etiqueta) = "es") }`,
    );
    const otros = base.activo
      ? await this.select(
          u,
          `SELECT ?ticket ?id ?titulo ?estado WHERE {
             ?ticket dny:sobreActivo <${base.activo}> ; dcterms:identifier ?id ; dcterms:title ?titulo ; dny:estado ?e . ?e skos:prefLabel ?estado .
             FILTER(?ticket != ${t} && ?e != <${URI.concepto('completado')}>)
           } ORDER BY DESC(?id)`,
        )
      : [];
    return {
      ticket: {
        uri: URI.ticket(id),
        titulo: base.titulo,
        estado: base.estado,
        registrado: base.registrado,
        clases: clases.map((c) => c.etiqueta),
      },
      activo: base.activo
        ? {
            uri: base.activo,
            serie: base.serie,
            marca: base.marca,
            modelo: base.modelo,
            cliente: base.clienteNombre ?? null,
            proveedor: base.proveedorNombre ?? null,
          }
        : null,
      garantia: base.activo
        ? {
            aplica: Boolean(base.esGarantia),
            uri: base.garantia ?? null,
            vigenteHasta: base.vigenteHasta ?? null,
            reclamableA: base.esGarantia ? (base.proveedorNombre ?? null) : null,
          }
        : null,
      otrosTicketsAbiertosDelActivo: otros,
      fuente: 'grafo',
      degradado: false,
    };
  }

  /** Degradación controlada: misma forma de respuesta, armada con las API REST de los servicios. */
  private async contextoDesdeApi(u: UsuarioActual, id: number) {
    const t = await this.fuentes.uno<{
      id: number;
      title: string;
      status: string;
      tipo: string;
      createdAt: string;
      activoSerie: string | null;
    }>('tickets', `/tickets/${id}`, u);
    if (!t) throw Problemas.noEncontrado(`El ticket ${id} no existe en su empresa.`);
    type Activo = {
      uri: string;
      serie: string;
      marca: string;
      modelo: string;
      cliente: string | null;
      proveedor: string | null;
    };
    type Garantia = { aplica: boolean; uri: string | null; vigenteHasta: string | null; reclamableA: string | null };
    let activo: Activo | null = null;
    let garantia: Garantia | null = null;
    if (t.activoSerie) {
      const a = await this.fuentes
        .uno<{
          serie: string;
          marca: string;
          modelo: string;
        }>('activos', `/activos/${encodeURIComponent(t.activoSerie)}`, u)
        .catch(() => null);
      const gs = await this.fuentes
        .uno<
          { id: number; fechaInicio: string; fechaFin: string }[]
        >('activos', `/activos/${encodeURIComponent(t.activoSerie)}/garantias`, u)
        .catch(() => null);
      const dia = t.createdAt.slice(0, 10);
      const aplicable = (gs ?? []).find((g) => vigenteEn(g, dia));
      if (a)
        activo = {
          uri: URI.activo(a.serie),
          serie: a.serie,
          marca: a.marca,
          modelo: a.modelo,
          cliente: null,
          proveedor: null,
        };
      garantia = {
        aplica: t.tipo === 'incidencia' && Boolean(aplicable),
        uri: aplicable ? URI.garantia(aplicable.id) : null,
        vigenteHasta: aplicable?.fechaFin ?? null,
        reclamableA: null,
      };
    }
    return {
      ticket: { uri: URI.ticket(id), titulo: t.title, estado: t.status, registrado: t.createdAt, clases: [] },
      activo,
      garantia,
      otrosTicketsAbiertosDelActivo: [],
      fuente: 'api',
      degradado: true,
      advertencia:
        'El grafo de conocimiento no está disponible: se muestran solo los datos básicos obtenidos de las API.',
    };
  }

  /** Q8 · Descripción de un recurso (todas sus tripletas de entrada y salida) para Linked Data. */
  async describir(u: UsuarioActual, uri: string) {
    if (!esUriDanyris(uri))
      throw Problemas.validacion('La URI debe pertenecer a https://danyris.test/.', [
        { campo: 'uri', mensaje: 'URI no permitida' },
      ]);
    const nt = await this.sparql.construir(
      `CONSTRUCT { <${uri}> ?p ?o . ?s ?q <${uri}> } WHERE { { <${uri}> ?p ?o } UNION { ?s ?q <${uri}> } }`,
      this.grafos(u),
    );
    if (!nt.trim()) throw Problemas.noEncontrado(`El recurso ${uri} no está en el grafo de su empresa.`);
    return nt;
  }

  /** Q9 · Consulta SPARQL libre de solo lectura (SELECT/ASK) sobre el grafo de la empresa y la ontología. */
  async libre(u: UsuarioActual, consulta: string) {
    // Se quitan las líneas de comentario (# ...) antes de analizar la consulta.
    const q = consulta
      .split('\n')
      .filter((l) => !l.trim().startsWith('#'))
      .join('\n')
      .trim();
    const sinCadenas = q.replace(/"([^"\\]|\\.)*"|'([^'\\]|\\.)*'/g, '""');
    if (q.length > 4000) throw Problemas.validacion('La consulta supera los 4000 caracteres.');
    if (!/^(\s*(PREFIX|BASE)\s+[^\n]*\n)*\s*(SELECT|ASK)\b/i.test(q)) {
      throw Problemas.validacion('Solo se permiten consultas SELECT o ASK.', [
        { campo: 'consulta', mensaje: 'tipo de consulta no permitido' },
      ]);
    }
    // FROM/GRAPH cambiarían el conjunto de datos y SERVICE haría que el almacén consulte servidores externos.
    const prohibida = /\b(FROM|GRAPH|SERVICE|INSERT|DELETE|LOAD|CLEAR|DROP|CREATE|COPY|MOVE|ADD)\b/i.exec(sinCadenas);
    if (prohibida) {
      throw Problemas.validacion(
        `La palabra clave ${prohibida[1].toUpperCase()} no está permitida: la consulta se ejecuta solo sobre el grafo de su empresa.`,
        [{ campo: 'consulta', mensaje: `uso de ${prohibida[1].toUpperCase()}` }],
      );
    }
    return this.sparql.consultaLibre(`${PREFIJOS}\n${q}`, this.grafos(u));
  }
}
