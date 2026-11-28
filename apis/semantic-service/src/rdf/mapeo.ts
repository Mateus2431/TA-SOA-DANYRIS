import { booleano, cadena, entero, fecha, fechaHora, Grafo, texto, u } from './ntriples';
import { CLASE_POR_TIPO, NS, URI } from './vocabulario';

/** Registros tal como los entregan las API REST de los servicios de origen. */
export interface TicketApi {
  id: number;
  title: string;
  description?: string | null;
  status: string;
  prioridad: string;
  categoria: string;
  tipo: string;
  empresaId: number | null;
  createdAt: string;
  updatedAt: string;
  confirmadoPorUsuario?: boolean;
  activoSerie?: string | null;
  servicioCodigo?: string | null;
  creator?: { id: number; username: string } | null;
  usuarioSolicitante?: { id: number; username: string } | null;
  assignedTo?: { id: number; username: string } | null;
}
export interface OrganizacionApi {
  ruc: string;
  razonSocial: string;
}
export interface ActivoApi {
  serie: string;
  tipo: string;
  marca: string;
  modelo: string;
  clienteRuc: string;
  proveedorRuc: string | null;
  fechaVenta: string | null;
  comprobante?: string | null;
}
export interface ServicioApi {
  codigo: string;
  nombre: string;
  tipo: string;
  clienteRuc: string;
  fechaInicio: string | null;
  fechaFin: string | null;
  estado: string;
}
export interface GarantiaApi {
  id: number;
  activoSerie: string | null;
  servicioCodigo: string | null;
  origen: string;
  fechaInicio: string;
  fechaFin: string;
  cobertura?: string | null;
}

export interface Fuentes {
  empresa: { id: number; ruc: string | null; razonSocial?: string | null };
  tickets: TicketApi[];
  clientes: OrganizacionApi[];
  proveedores: OrganizacionApi[];
  activos: ActivoApi[];
  servicios: ServicioApi[];
  garantias: GarantiaApi[];
}

const D = NS.dny;
const S = NS.schema;

/** ¿La garantía estaba vigente en la fecha (AAAA-MM-DD) indicada? */
export const vigenteEn = (g: Pick<GarantiaApi, 'fechaInicio' | 'fechaFin'>, dia: string) =>
  g.fechaInicio <= dia && dia <= g.fechaFin;

/**
 * Convierte los datos de una empresa en su grafo RDF (Avance 9). Además de traducir cada registro, el
 * mapeo materializa dos inferencias de la ontología para que las consultas no necesiten un razonador:
 *  - cada ticket recibe también el tipo de sus superclases (dny:Ticket);
 *  - una incidencia sobre un activo con garantía vigente en la fecha del ticket es una
 *    dny:SolicitudDeGarantia, enlazada con la garantía aplicable (dny:garantiaAplicable).
 */
export function aGrafo(f: Fuentes): { grafo: Grafo; inferidas: number } {
  const g = new Grafo();
  const emp = URI.empresa(f.empresa.id);
  g.tipo(emp, `${D}Empresa`);
  if (f.empresa.ruc) g.agregar(emp, `${D}ruc`, cadena(f.empresa.ruc));
  if (f.empresa.razonSocial) g.agregar(emp, `${S}name`, texto(f.empresa.razonSocial));

  for (const c of f.clientes) {
    const x = URI.cliente(c.ruc);
    g.tipo(x, `${D}Cliente`).agregar(x, `${D}ruc`, cadena(c.ruc)).agregar(x, `${S}name`, texto(c.razonSocial));
    if (c.ruc === f.empresa.ruc) g.agregar(emp, `${D}esCliente`, u(x));
  }
  for (const p of f.proveedores) {
    const x = URI.proveedor(p.ruc);
    g.tipo(x, `${D}Proveedor`).agregar(x, `${D}ruc`, cadena(p.ruc)).agregar(x, `${S}name`, texto(p.razonSocial));
  }
  for (const a of f.activos) {
    const x = URI.activo(a.serie);
    g.tipo(x, `${D}Activo`)
      .agregar(x, `${S}serialNumber`, cadena(a.serie))
      .agregar(x, `${S}brand`, cadena(a.marca))
      .agregar(x, `${S}model`, cadena(a.modelo))
      .agregar(x, `${D}tipoActivo`, cadena(a.tipo))
      .agregar(x, `${D}cliente`, u(URI.cliente(a.clienteRuc)))
      .agregar(x, `${D}comprobante`, a.comprobante ? cadena(a.comprobante) : null)
      .agregar(x, `${D}fechaVenta`, a.fechaVenta ? fecha(a.fechaVenta) : null);
    if (a.proveedorRuc) g.agregar(x, `${D}proveedor`, u(URI.proveedor(a.proveedorRuc)));
  }
  for (const s of f.servicios) {
    const x = URI.servicio(s.codigo);
    g.tipo(x, `${D}Servicio`)
      .agregar(x, `${S}name`, texto(s.nombre))
      .agregar(x, `${S}serviceType`, cadena(s.tipo))
      .agregar(x, `${D}cliente`, u(URI.cliente(s.clienteRuc)))
      .agregar(x, `${D}estadoServicio`, cadena(s.estado))
      .agregar(x, `${D}vigenteDesde`, s.fechaInicio ? fecha(s.fechaInicio) : null)
      .agregar(x, `${D}vigenteHasta`, s.fechaFin ? fecha(s.fechaFin) : null);
  }
  for (const w of f.garantias) {
    const x = URI.garantia(w.id);
    const cubre = w.activoSerie ? URI.activo(w.activoSerie) : w.servicioCodigo ? URI.servicio(w.servicioCodigo) : null;
    g.tipo(x, `${D}Garantia`)
      .agregar(x, `${D}origenGarantia`, cadena(w.origen))
      .agregar(x, `${D}vigenteDesde`, fecha(w.fechaInicio))
      .agregar(x, `${D}vigenteHasta`, fecha(w.fechaFin))
      .agregar(x, `${S}description`, w.cobertura ? texto(w.cobertura) : null);
    if (cubre) g.agregar(x, `${D}cubre`, u(cubre)).agregar(cubre, `${D}tieneGarantia`, u(x));
  }

  const usuarios = new Map<number, string>();
  const persona = (p?: { id: number; username: string } | null) => {
    if (!p) return null;
    usuarios.set(p.id, p.username);
    return u(URI.usuario(p.id));
  };

  let inferidas = 0;
  for (const t of f.tickets) {
    const x = URI.ticket(t.id);
    g.tipo(x, `${D}Ticket`)
      .tipo(x, CLASE_POR_TIPO[t.tipo] ?? `${D}Ticket`)
      .agregar(x, `${NS.dcterms}identifier`, entero(t.id))
      .agregar(x, `${NS.dcterms}title`, texto(t.title))
      .agregar(x, `${NS.dcterms}description`, t.description ? texto(t.description) : null)
      .agregar(x, `${D}estado`, u(URI.concepto(t.status)))
      .agregar(x, `${D}prioridad`, u(URI.concepto(t.prioridad)))
      .agregar(x, `${D}categoria`, u(URI.concepto(t.categoria)))
      .agregar(x, `${D}perteneceA`, u(t.empresaId ? URI.empresa(t.empresaId) : emp))
      .agregar(x, `${D}registradoEn`, fechaHora(t.createdAt))
      .agregar(x, `${D}actualizadoEn`, fechaHora(t.updatedAt))
      .agregar(x, `${D}conformidad`, booleano(Boolean(t.confirmadoPorUsuario)))
      .agregar(x, `${D}registradoPor`, persona(t.usuarioSolicitante ?? t.creator))
      .agregar(x, `${D}asignadoA`, persona(t.assignedTo))
      .agregar(x, `${D}sobreActivo`, t.activoSerie ? u(URI.activo(t.activoSerie)) : null)
      .agregar(x, `${D}sobreServicio`, t.servicioCodigo ? u(URI.servicio(t.servicioCodigo)) : null);

    // Inferencia: incidencia + garantía vigente del activo en la fecha del ticket → solicitud de garantía.
    if (t.tipo === 'incidencia' && t.activoSerie) {
      const dia = new Date(t.createdAt).toISOString().slice(0, 10);
      const aplicable = f.garantias.find((w) => w.activoSerie === t.activoSerie && vigenteEn(w, dia));
      if (aplicable) {
        g.tipo(x, `${D}SolicitudDeGarantia`).agregar(x, `${D}garantiaAplicable`, u(URI.garantia(aplicable.id)));
        inferidas += 1;
      }
    }
  }
  // Solo el nombre de las personas (minimización de datos personales: sin correo ni teléfono).
  for (const [id, nombre] of usuarios)
    g.tipo(URI.usuario(id), `${D}Usuario`).agregar(URI.usuario(id), `${NS.foaf}name`, cadena(nombre));
  return { grafo: g, inferidas };
}
