import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { UsuarioActual } from '../auth/usuario-actual';
import { Problemas } from '../common/problema';
import { ActivoApi, aGrafo, GarantiaApi, OrganizacionApi, ServicioApi, TicketApi } from '../rdf/mapeo';
import { cadena, entero, fechaHora, u } from '../rdf/ntriples';
import { NS, URI } from '../rdf/vocabulario';
import { SparqlClient } from '../sparql/sparql.client';
import { FuentesClient } from './fuentes.client';

export const ONTOLOGIA_TTL = () =>
  readFileSync(
    [
      resolve(__dirname, '..', '..', 'ontologia', 'danyris.ttl'),
      resolve(process.cwd(), 'ontologia', 'danyris.ttl'),
    ].find((r) => {
      try {
        readFileSync(r);
        return true;
      } catch {
        return false;
      }
    })!,
    'utf8',
  );

/**
 * Sincronización del grafo de conocimiento (Avance 9). Construye el grafo RDF de la empresa del usuario a
 * partir de las API de los servicios y lo publica en Fuseki con un PUT del Graph Store: la operación es
 * idempotente (repetirla deja el mismo grafo) y reemplaza por completo la versión anterior. La ontología
 * se carga en su propio grafo al iniciar y en cada sincronización.
 */
@Injectable()
export class SincronizacionService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Sincronizacion');

  constructor(
    private readonly sparql: SparqlClient,
    private readonly fuentes: FuentesClient,
  ) {}

  async onApplicationBootstrap() {
    try {
      await this.sparql.reemplazarGrafoTurtle(URI.grafoOntologia, ONTOLOGIA_TTL());
      this.logger.log('Ontología cargada en el almacén RDF.');
    } catch {
      this.logger.warn('El almacén RDF no está disponible: la ontología se cargará en la primera sincronización.');
    }
  }

  async sincronizar(usuario: UsuarioActual) {
    if (!usuario.empresaId) throw Problemas.noProcesable('Su usuario no tiene una empresa asociada.');
    const inicio = new Date();
    const [tickets, clientes, proveedores, activos, servicios, garantias, sesion] = await Promise.all([
      this.fuentes.todos<TicketApi>('tickets', 'tickets', usuario),
      this.fuentes.todos<OrganizacionApi>('activos', 'clientes', usuario),
      this.fuentes.todos<OrganizacionApi>('activos', 'proveedores', usuario),
      this.fuentes.todos<ActivoApi>('activos', 'activos', usuario),
      this.fuentes.todos<ServicioApi>('activos', 'servicios', usuario),
      this.fuentes.todos<GarantiaApi>('activos', 'garantias', usuario),
      this.fuentes.uno<{ empresa?: { razonSocial: string; ruc: string } }>('tickets', '/auth/sesion', usuario),
    ]);
    const empresa = {
      id: usuario.empresaId,
      ruc: sesion?.empresa?.ruc ?? usuario.empresaRuc,
      razonSocial: sesion?.empresa?.razonSocial,
    };
    const { grafo, inferidas } = aGrafo({
      empresa,
      tickets: tickets.filter((t) => !t.empresaId || t.empresaId === usuario.empresaId),
      clientes,
      proveedores,
      activos,
      servicios,
      garantias,
    });
    const nombreGrafo = URI.grafoEmpresa(usuario.empresaId);
    const fin = new Date();
    // Metadatos de la sincronización dentro del propio grafo (procedencia).
    const triples = grafo.tamano + 4;
    grafo
      .agregar(nombreGrafo, `${NS.dny}sincronizadoEn`, fechaHora(fin.toISOString()))
      .agregar(nombreGrafo, `${NS.dny}sincronizadoPor`, u(URI.usuario(usuario.id)))
      .agregar(nombreGrafo, `${NS.dny}triples`, entero(triples))
      .agregar(
        nombreGrafo,
        `${NS.dcterms}source`,
        cadena('API REST v1 de los servicios de Tickets y de Clientes y Activos'),
      );

    await this.sparql.reemplazarGrafoTurtle(URI.grafoOntologia, ONTOLOGIA_TTL());
    await this.sparql.reemplazarGrafo(nombreGrafo, grafo.serializar());
    const resultado = {
      grafo: nombreGrafo,
      triples,
      recursos: {
        tickets: tickets.length,
        clientes: clientes.length,
        proveedores: proveedores.length,
        activos: activos.length,
        servicios: servicios.length,
        garantias: garantias.length,
      },
      inferencias: { solicitudesDeGarantia: inferidas },
      inicio: inicio.toISOString(),
      fin: fin.toISOString(),
      duracionMs: Date.now() - inicio.getTime(),
    };
    this.logger.log(
      `Grafo ${nombreGrafo}: ${triples} tripletas (${tickets.length} tickets, ${activos.length} activos).`,
    );
    return resultado;
  }

  /** Última sincronización de la empresa (metadatos guardados en el grafo). */
  async ultima(usuario: UsuarioActual) {
    const g = URI.grafoEmpresa(usuario.empresaId ?? 0);
    const r = await this.sparql.consultar(
      `SELECT ?en ?por ?triples WHERE { <${g}> dny:sincronizadoEn ?en ; dny:triples ?triples . OPTIONAL { <${g}> dny:sincronizadoPor ?por } } LIMIT 1`,
      [g],
    );
    const b = r.results?.bindings[0];
    if (!b)
      throw Problemas.noEncontrado(
        'El grafo de su empresa aún no se ha sincronizado (POST /semantica/sincronizaciones).',
      );
    const antiguedadMin = Math.round((Date.now() - Date.parse(b.en.value)) / 60000);
    return {
      grafo: g,
      sincronizadoEn: b.en.value,
      sincronizadoPor: b.por?.value ?? null,
      triples: Number(b.triples.value),
      antiguedadMinutos: antiguedadMin,
    };
  }
}
