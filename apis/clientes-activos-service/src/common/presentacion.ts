import type { Activo } from '../activos/activo.entity';
import type { Cliente } from '../clientes/cliente.entity';
import type { Garantia } from '../garantias/garantia.entity';
import type { Importacion } from '../importaciones/importacion.entity';
import type { Proveedor } from '../proveedores/proveedor.entity';
import type { Servicio } from '../servicios/servicio.entity';

/** Representaciones públicas de los recursos tal como las define el contrato OpenAPI. */
const iso = (d?: Date | null) => (d ? new Date(d).toISOString() : null);

export const aCliente = (c: Cliente) => ({
  ruc: c.ruc,
  razonSocial: c.razonSocial,
  direccion: c.direccion ?? null,
  contactoNombre: c.contactoNombre ?? null,
  contactoEmail: c.contactoEmail ?? null,
  contactoTelefono: c.contactoTelefono ?? null,
  createdAt: iso(c.createdAt)!,
  updatedAt: iso(c.updatedAt)!,
});

export const aProveedor = (p: Proveedor) => ({
  ruc: p.ruc,
  razonSocial: p.razonSocial,
  contactoEmail: p.contactoEmail ?? null,
  telefono: p.telefono ?? null,
  createdAt: iso(p.createdAt)!,
  updatedAt: iso(p.updatedAt)!,
});

export const aActivo = (a: Activo) => ({
  serie: a.serie,
  tipo: a.tipo,
  marca: a.marca,
  modelo: a.modelo,
  clienteRuc: a.clienteRuc,
  proveedorRuc: a.proveedorRuc ?? null,
  fechaVenta: a.fechaVenta ?? null,
  comprobante: a.comprobante ?? null,
  observaciones: a.observaciones ?? null,
  createdAt: iso(a.createdAt)!,
  updatedAt: iso(a.updatedAt)!,
});

export const aServicio = (s: Servicio) => ({
  codigo: s.codigo,
  nombre: s.nombre,
  tipo: s.tipo,
  clienteRuc: s.clienteRuc,
  fechaInicio: s.fechaInicio,
  fechaFin: s.fechaFin ?? null,
  estado: s.estado,
  descripcion: s.descripcion ?? null,
  createdAt: iso(s.createdAt)!,
  updatedAt: iso(s.updatedAt)!,
});

export const aGarantia = (g: Garantia) => ({
  id: g.id,
  activoSerie: g.activoSerie ?? null,
  servicioCodigo: g.servicioCodigo ?? null,
  origen: g.origen,
  fechaInicio: g.fechaInicio,
  fechaFin: g.fechaFin,
  cobertura: g.cobertura ?? null,
  createdAt: iso(g.createdAt)!,
  updatedAt: iso(g.updatedAt)!,
});

export const aImportacion = (i: Importacion) => ({
  id: i.id,
  tipo: i.tipo,
  archivoNombre: i.archivoNombre,
  estado: i.estado,
  totalFilas: i.totalFilas,
  insertadas: i.insertadas,
  actualizadas: i.actualizadas,
  rechazadas: i.rechazadas,
  errores: i.errores ?? [],
  creadoPor: i.creadoPor ?? null,
  createdAt: iso(i.createdAt)!,
  finishedAt: iso(i.finishedAt),
});
