// src/lib/api.ts
// Consumidor de la API REST v1. El navegador habla solo con el servidor de Next.js (/api/bff), que
// agrega el token de Keycloak guardado en una cookie HttpOnly y reenvía al API Gateway (patrón BFF).
import { useAuthStore } from '@/components/useAuthStore';
import axios, { AxiosError, AxiosResponse } from 'axios';

const instance = axios.create({
  baseURL: '/api/bff',
  // Cabecera que solo puede poner el JavaScript del propio sitio (protección CSRF del BFF).
  headers: { 'X-Requested-With': 'danyris-web' },
  withCredentials: true,
});

/** Envía al inicio de sesión de Keycloak y vuelve a la página actual al terminar. */
export function irAlInicioDeSesion() {
  if (typeof window === 'undefined') return;
  const volver = window.location.pathname + window.location.search;
  window.location.href = `/api/auth/login?volver=${encodeURIComponent(volver)}`;
}

export type Meta = {
  requestId?: string;
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  advertencias?: string[];
};

/**
 * La API responde { data, meta }. Para no cambiar cada pantalla, el interceptor deja en
 * `res.data` solo el recurso y expone `res.meta` (paginación, advertencias, requestId).
 */
instance.interceptors.response.use(
  (res: AxiosResponse) => {
    const cuerpo = res.data;
    if (cuerpo && typeof cuerpo === 'object' && 'data' in cuerpo && 'meta' in cuerpo) {
      (res as any).meta = cuerpo.meta as Meta;
      res.data = Array.isArray(cuerpo.data) ? cuerpo.data.map(adaptarSla) : adaptarSla(cuerpo.data);
    }
    return res;
  },
  (err: AxiosError<any>) => {
    const problema = err.response?.data;
    // Errores RFC 9457: se arma un `message` legible para las alertas existentes.
    if (problema && typeof problema === 'object' && 'detail' in problema) {
      const campos = Array.isArray(problema.errors)
        ? problema.errors.map((e: any) => e.mensaje).join(' · ')
        : '';
      problema.message = campos ? `${problema.detail} ${campos}` : problema.detail;
    }
    // Sesión vencida, revocada o cuenta deshabilitada → iniciar sesión otra vez en Keycloak.
    if (err.response?.status === 401 && typeof window !== 'undefined') {
      useAuthStore.getState().clearAuth();
      if (!window.location.pathname.startsWith('/login')) irAlInicioDeSesion();
    }
    return Promise.reject(err);
  },
);

export default instance;

/**
 * La API expone el SLA del ticket como objeto de solo lectura (`ticket.sla`). Las pantallas existentes
 * leen los campos planos (slaStartAt, deadlineAt…), así que se derivan aquí sin volver a escribirlos.
 */
function adaptarSla(t: any) {
  if (!t || typeof t !== 'object' || !('sla' in t)) return t;
  const s = t.sla;
  return {
    ...t,
    slaTotalMinutos: s?.totalMinutos ?? null,
    slaStartAt: s?.inicio ?? null,
    slaGreenEndAt: s?.finVerde ?? null,
    slaYellowEndAt: s?.finAmarillo ?? null,
    deadlineAt: s?.vencimiento ?? null,
    slaSemaforo: s?.semaforo ?? null,
  };
}

/** Extrae un mensaje de error legible (detalle RFC 9457 o mensaje genérico). */
export function mensajeError(err: any, porDefecto = 'Ocurrió un error.') {
  return err?.response?.data?.message || err?.message || porDefecto;
}

/** Recorre todas las páginas de un listado (limit=100) y devuelve todos los elementos. */
export async function obtenerTodos<T = any>(url: string, params: Record<string, any> = {}): Promise<T[]> {
  const items: T[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const res = await instance.get(url, { params: { ...params, page, limit: 100 } });
    items.push(...((res.data as T[]) ?? []));
    totalPages = (res as any).meta?.totalPages ?? 1;
    page++;
  } while (page <= totalPages && page <= 50);
  return items;
}

/* =======================
   AUTH
========================== */

/** Sesión actual (la consulta el servidor de Next.js con el token de la cookie). null si no hay sesión. */
export async function obtenerSesion() {
  const r = await fetch('/api/auth/sesion', { credentials: 'same-origin', cache: 'no-store' });
  if (!r.ok) return null;
  const s = await r.json();
  const user = {
    id: s.usuario.id,
    username: s.usuario.username,
    email: s.usuario.email,
    role: s.usuario.role,
    empresaId: s.usuario.empresaId,
    empresaNombre: s.empresa?.razonSocial ?? null,
    empresaRuc: s.empresa?.ruc ?? null,
  };
  useAuthStore.getState().setAuth(true, user);
  return user;
}

/** Cierra la sesión en Keycloak y borra las cookies. */
export async function cerrarSesion() {
  await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-Requested-With': 'danyris-web' } }).catch(() => undefined);
  useAuthStore.getState().clearAuth();
}

/* =======================
   TICKETS
========================== */

export const getTickets = (params: Record<string, any> = {}) => obtenerTodos('/tickets', params);

export async function createTicket(formData: FormData) {
  const res = await instance.post('/tickets', formData);
  return { ticket: res.data, advertencias: ((res as any).meta?.advertencias ?? []) as string[] };
}

export async function getTicketById(ticketId: number | string) {
  const res = await instance.get(`/tickets/${ticketId}`);
  return { ticket: res.data, advertencias: ((res as any).meta?.advertencias ?? []) as string[] };
}

export async function getTicketHistory(id: number | string) {
  const res = await instance.get(`/tickets/${id}/historial`);
  return res.data;
}

export async function cambiarEstado(ticketId: number, status: string, mensaje?: string) {
  const res = await instance.patch(`/tickets/${ticketId}/estado`, { status, ...(mensaje ? { mensaje } : {}) });
  return res.data;
}

export async function actualizarTicket(ticketId: number, cambios: Record<string, any>) {
  const res = await instance.patch(`/tickets/${ticketId}`, cambios);
  return res.data;
}

export async function asignarTicket(ticketId: number, assignedToId: number) {
  const res = await instance.patch(`/tickets/${ticketId}/asignacion`, { assignedToId });
  return res.data;
}

/** Conformidad del solicitante: true = confirma la resolución; false = la rechaza (reapertura). */
export async function registrarConformidad(ticketId: number, conforme: boolean, mensaje?: string) {
  const res = await instance.put(`/tickets/${ticketId}/conformidad`, { conforme, ...(mensaje ? { mensaje } : {}) });
  return res.data;
}

export async function definirSla(ticketId: number, sla: Record<string, number>) {
  const res = await instance.put(`/tickets/${ticketId}/sla`, sla);
  return res.data;
}

export async function comentarTicket(ticketId: number, mensaje: string, archivos: File[] = []) {
  if (archivos.length === 0) {
    const res = await instance.post(`/tickets/${ticketId}/comentarios`, { mensaje });
    return res.data;
  }
  const fd = new FormData();
  if (mensaje) fd.append('mensaje', mensaje);
  archivos.forEach((f) => fd.append('archivos', f));
  const res = await instance.post(`/tickets/${ticketId}/comentarios`, fd);
  return res.data;
}

/** POST /tickets/{id}/adjuntos: registra 1 a 3 archivos sin necesidad de comentario. */
export async function subirAdjuntos(ticketId: number, archivos: File[]) {
  const fd = new FormData();
  archivos.forEach((f) => fd.append('archivos', f));
  const res = await instance.post(`/tickets/${ticketId}/adjuntos`, fd);
  return res.data as any[];
}

/** GET /tickets/{id}/adjuntos: todos los archivos del ticket con su origen y autor. */
export async function listarAdjuntos(ticketId: number | string) {
  const res = await instance.get(`/tickets/${ticketId}/adjuntos`);
  return res.data as {
    nombre: string;
    url: string;
    tipo: string;
    tamanoBytes: number | null;
    origen: 'registro' | 'comentario' | 'adjunto';
    fecha: string;
    subidoPor: { id: number; username: string } | null;
    /** SHA-256 y SHA-512 registrados al subir el archivo (integridad). */
    huellas: { sha256: string; sha512: string } | null;
  }[];
}

/** Descarga la constancia de conformidad firmada digitalmente (ECDSA P-384) de un ticket completado. */
export async function descargarConstancia(ticketId: number) {
  const res = await instance.get(`/tickets/${ticketId}/constancia`);
  const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `constancia-ticket-${ticketId}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Los adjuntos están protegidos: se descargan con el token y se abren como blob. */
export async function abrirAdjunto(ticketId: number, archivo: string) {
  const res = await instance.get(`/tickets/${ticketId}/adjuntos/${encodeURIComponent(archivo)}`, {
    responseType: 'blob',
  });
  const url = URL.createObjectURL(res.data as Blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/* =======================
   USUARIOS / EMPRESAS
========================== */

export const getUsersByEmpresa = (role?: 'user' | 'ti' | 'admin' | 'super-admi') =>
  obtenerTodos('/usuarios', role ? { role } : {});

export async function getEmpresaById(empresaId: number | string) {
  const res = await instance.get(`/empresas/${empresaId}`);
  return res.data;
}

export async function createUsuario(data: { username: string; email: string; password: string; role: string }) {
  const res = await instance.post('/usuarios', data);
  return res.data;
}

export async function actualizarUsuario(id: number, cambios: Record<string, any>) {
  const res = await instance.patch(`/usuarios/${id}`, cambios);
  return res.data;
}

export async function registerEmpresaAdmin(data: {
  razonSocial: string;
  telefono: string;
  correoContacto: string;
  ruc: string;
  adminNombre: string;
  adminEmail: string;
  adminPassword: string;
  smtpPassword?: string;
}) {
  try {
    const res = await instance.post('/empresas', {
      razonSocial: data.razonSocial,
      telefono: data.telefono,
      correoContacto: data.correoContacto,
      ruc: data.ruc,
      admin: {
        username: data.adminNombre,
        email: data.adminEmail,
        password: data.adminPassword,
        ...(data.smtpPassword ? { smtpPassword: data.smtpPassword } : {}),
      },
    });
    return res.data;
  } catch (err: any) {
    throw new Error(mensajeError(err, 'Error al registrar empresa/admin'));
  }
}

/* =======================
   NOTIFICACIONES
========================== */

export async function contarNoLeidas() {
  const res = await instance.get('/notificaciones', { params: { read: false, limit: 1 } });
  return ((res as any).meta?.total ?? 0) as number;
}

export async function getNotificaciones() {
  const res = await instance.get('/notificaciones', { params: { limit: 30 } });
  return res.data as any[];
}

export async function marcarTodasLeidas() {
  await instance.patch('/notificaciones', { read: true });
}

/* =======================
   CLIENTES Y ACTIVOS (Servicio de Clientes y Activos)
========================== */

export const getClientes = (params: Record<string, any> = {}) => obtenerTodos('/clientes', params);
export const getActivos = (params: Record<string, any> = {}) => obtenerTodos('/activos', params);
export const getServicios = (params: Record<string, any> = {}) => obtenerTodos('/servicios', params);
export const getGarantias = (params: Record<string, any> = {}) => obtenerTodos('/garantias', params);

export async function consultarGarantia(serie: string, fecha?: string) {
  const res = await instance.get(`/activos/${encodeURIComponent(serie)}/garantia`, { params: fecha ? { fecha } : {} });
  return res.data;
}

export async function subirImportacion(tipo: string, archivo: File) {
  const fd = new FormData();
  fd.append('tipo', tipo);
  fd.append('archivo', archivo);
  const res = await instance.post('/importaciones', fd);
  return res.data;
}

/** POST /importaciones/perfiles: analiza el archivo (incompatibilidades entre fuentes) sin guardar nada. */
export async function perfilarFuente(tipo: string, archivo: File) {
  const fd = new FormData();
  fd.append('tipo', tipo);
  fd.append('archivo', archivo);
  const res = await instance.post('/importaciones/perfiles', fd);
  return res.data;
}

export async function getImportacion(id: string) {
  const res = await instance.get(`/importaciones/${id}`);
  return res.data;
}

export async function getImportaciones() {
  const res = await instance.get('/importaciones', { params: { limit: 20 } });
  return res.data as any[];
}

export async function descargarPlantilla(tipo: string) {
  const res = await instance.get(`/importaciones/plantillas/${tipo}`, { responseType: 'blob' });
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `plantilla-${tipo}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/* =======================
   SERVICIO SEMÁNTICO (grafo de conocimiento RDF / SPARQL)
========================== */

export type FilaSparql = Record<string, string | number | boolean | null>;
export type ContextoTicket = {
  ticket: { uri: string; titulo: string; estado: string; registrado: string; clases: string[] };
  activo: { uri: string; serie: string; marca: string; modelo: string; cliente: string | null; proveedor: string | null } | null;
  garantia: { aplica: boolean; uri: string | null; vigenteHasta: string | null; reclamableA: string | null } | null;
  otrosTicketsAbiertosDelActivo: FilaSparql[];
  fuente: 'grafo' | 'api';
  degradado: boolean;
  advertencia?: string;
};

export async function sincronizarGrafo() {
  const res = await instance.post('/semantica/sincronizaciones');
  return res.data as {
    grafo: string;
    triples: number;
    recursos: Record<string, number>;
    inferencias: { solicitudesDeGarantia: number };
    duracionMs: number;
  };
}

export async function ultimaSincronizacion() {
  const res = await instance.get('/semantica/sincronizaciones/ultima');
  return res.data as { grafo: string; sincronizadoEn: string; triples: number; antiguedadMinutos: number };
}

export async function consultarSemantica<T = FilaSparql[]>(ruta: string, params: Record<string, string> = {}) {
  const res = await instance.get(`/semantica/${ruta}`, { params });
  return res.data as T;
}

export const contextoTicket = (id: number) => consultarSemantica<ContextoTicket>(`tickets/${id}/contexto`);
export const ticketsSimilares = (id: number) => consultarSemantica(`tickets/${id}/similares`);

export async function consultaSparql(consulta: string) {
  const res = await instance.post('/semantica/consultas', { consulta });
  return res.data as { head: { vars?: string[] }; results?: { bindings: Record<string, { value: string }>[] }; boolean?: boolean };
}

/** Descarga la ontología o un recurso en Turtle / JSON-LD. */
export async function descargarRdf(ruta: 'ontologia' | 'recursos', formato: 'text/turtle' | 'application/ld+json', uri?: string) {
  const res = await instance.get(`/semantica/${ruta}`, { params: uri ? { uri } : {}, headers: { Accept: formato }, responseType: 'text', transformResponse: (d) => d });
  return res.data as string;
}
