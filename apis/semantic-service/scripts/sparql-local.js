#!/usr/bin/env node
/**
 * Almacén SPARQL local para desarrollo SIN Docker y para las pruebas automatizadas.
 * Implementa el subconjunto del protocolo SPARQL 1.1 que usa el servicio semántico, con las mismas rutas
 * que Apache Jena Fuseki (dataset /danyris), sobre Oxigraph en memoria:
 *   POST /danyris/query    (application/sparql-query; default-graph-uri opcional) → JSON / N-Triples
 *   POST /danyris/update   (application/sparql-update)
 *   PUT  /danyris/data?graph=<iri>   (Graph Store: reemplaza el grafo; text/turtle o application/n-triples)
 *   GET  /$/ping
 * En Docker se usa Fuseki 6.2.0 (apis/fuseki/Dockerfile); este servidor no persiste datos.
 *
 *   npm run sparql:local            → http://localhost:3030/danyris
 */
const http = require('http');
const { Store, namedNode, defaultGraph } = require('oxigraph');

function leer(req) {
  return new Promise((ok, mal) => {
    let d = '';
    req.setEncoding('utf8');
    req.on('data', (c) => (d += c));
    req.on('end', () => ok(d));
    req.on('error', mal);
  });
}

function crearServidor({ dataset = 'danyris' } = {}) {
  const store = new Store();
  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const responder = (status, cuerpo, tipo = 'text/plain; charset=utf-8') => {
      res.writeHead(status, { 'Content-Type': tipo });
      res.end(cuerpo);
    };
    try {
      if (url.pathname === '/$/ping') return responder(200, new Date().toISOString());
      const base = `/${dataset}`;
      if (url.pathname === `${base}/query` && (req.method === 'POST' || req.method === 'GET')) {
        let consulta = url.searchParams.get('query');
        if (req.method === 'POST') {
          const cuerpo = await leer(req);
          consulta = (req.headers['content-type'] || '').includes('application/x-www-form-urlencoded') ? new URLSearchParams(cuerpo).get('query') : cuerpo;
        }
        const grafos = url.searchParams.getAll('default-graph-uri');
        const opciones = grafos.length ? { default_graph: grafos.map((g) => namedNode(g)), named_graphs: [] } : {};
        const accept = req.headers.accept || '';
        const esGrafo = /^\s*(PREFIX[^\n]*\n\s*)*(CONSTRUCT|DESCRIBE)\b/i.test(consulta);
        const formato = esGrafo ? 'application/n-triples' : 'application/sparql-results+json';
        const r = store.query(consulta, { ...opciones, results_format: formato });
        return responder(200, r, esGrafo ? 'application/n-triples' : 'application/sparql-results+json');
      }
      if (url.pathname === `${base}/update` && req.method === 'POST') {
        store.update(await leer(req));
        return responder(204, '');
      }
      if (url.pathname === `${base}/data` && (req.method === 'PUT' || req.method === 'DELETE' || req.method === 'GET')) {
        const g = url.searchParams.get('graph');
        const grafo = g ? namedNode(g) : defaultGraph();
        if (req.method === 'GET') return responder(200, store.dump({ format: 'application/n-triples', from_graph_name: grafo }), 'application/n-triples');
        for (const q of store.match(null, null, null, grafo)) store.delete(q);
        if (req.method === 'PUT') {
          const tipo = (req.headers['content-type'] || 'text/turtle').split(';')[0];
          store.load(await leer(req), { format: tipo, to_graph_name: grafo });
        }
        return responder(204, '');
      }
      responder(404, 'no encontrado');
    } catch (e) {
      responder(400, String(e.message || e));
    }
  });
  return { servidor, store };
}

if (require.main === module) {
  const puerto = Number(process.env.SPARQL_PUERTO || 3030);
  crearServidor().servidor.listen(puerto, '127.0.0.1', () => console.log(`Almacén SPARQL local en http://localhost:${puerto}/danyris (Oxigraph, en memoria)`));
}

module.exports = { crearServidor };
