/**
 * Datos FICTICIOS de demostración (no corresponden a personas ni empresas reales).
 * Los RUC y números de serie coinciden con la semilla del Servicio de Clientes y Activos,
 * de modo que los tickets de postventa se vinculan con equipos y garantías existentes.
 */
import { createHash } from 'crypto';
import type { Rol } from '../auth/usuario-actual';
import type { Categoria, Estado, Prioridad, Tipo } from '../tickets/ticket.entity';

/**
 * Contraseña de todas las cuentas de demostración. Vive solo en Keycloak (realm danyris importado desde
 * apis/keycloak/realm-danyris.json); cumple la política del realm (12 a 64 caracteres, no prohibida).
 * Cada cuenta tiene además su TOTP de laboratorio (npm run totp -- <correo>).
 */
export const PASSWORD_DEMO = 'Lurin-Soporte-2026';

/**
 * Id. fijo de cada cuenta demo en Keycloak: UUID v5 (RFC 9562) del espacio URL sobre
 * "https://danyris.test/usuarios/<correo>". El realm importado usa el mismo id.
 */
export function idKeycloakDemo(email: string) {
  const espacioUrl = Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex');
  const h = createHash('sha1').update(espacioUrl).update(`https://danyris.test/usuarios/${email}`).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

export const EMPRESAS_DEMO = [
  {
    clave: 'danyris',
    razonSocial: 'Soluciones Tecnológicas Danyris S.A.C.',
    ruc: '20601548721',
    telefono: '014305566',
    correoContacto: 'contacto@danyris.test',
  },
  {
    clave: 'andina',
    razonSocial: 'Comercial Andina del Sur S.A.C.',
    ruc: '20512345678',
    telefono: '014301122',
    correoContacto: 'contacto@andina.test',
  },
  {
    clave: 'clinica',
    razonSocial: 'Clínica Santa Rosa de Lurín S.A.C.',
    ruc: '20498765432',
    telefono: '014307788',
    correoContacto: 'contacto@clinica-santarosa.test',
  },
  {
    clave: 'pachacamac',
    razonSocial: 'Inversiones Pachacámac E.I.R.L.',
    ruc: '20545678901',
    telefono: '014309900',
    correoContacto: 'contacto@pachacamac.test',
  },
] as const;

export type ClaveEmpresa = (typeof EMPRESAS_DEMO)[number]['clave'];

export const USUARIOS_DEMO: { empresa: ClaveEmpresa; username: string; email: string; role: Rol }[] = [
  { empresa: 'danyris', username: 'Super Admin', email: 'superadmin@danyris.test', role: 'super-admi' },
  { empresa: 'danyris', username: 'Valeria Campos', email: 'supervisora@danyris.test', role: 'admin' },
  { empresa: 'danyris', username: 'Carlos Quispe', email: 'soporte1@danyris.test', role: 'ti' },
  { empresa: 'danyris', username: 'Lucía Mendoza', email: 'soporte2@danyris.test', role: 'ti' },
  { empresa: 'danyris', username: 'Ana Torres', email: 'marketing@danyris.test', role: 'user' },
  { empresa: 'danyris', username: 'Jorge Ramírez', email: 'ventas@danyris.test', role: 'user' },
  { empresa: 'danyris', username: 'Rosa Huamán', email: 'logistica@danyris.test', role: 'user' },

  { empresa: 'andina', username: 'María Salazar', email: 'admin@andina.test', role: 'admin' },
  { empresa: 'andina', username: 'Diego Paredes', email: 'ti@andina.test', role: 'ti' },
  { empresa: 'andina', username: 'Karen Flores', email: 'caja@andina.test', role: 'user' },
  { empresa: 'andina', username: 'Luis Vargas', email: 'almacen@andina.test', role: 'user' },

  { empresa: 'clinica', username: 'Héctor Rojas', email: 'admin@clinica-santarosa.test', role: 'admin' },
  { empresa: 'clinica', username: 'Miguel Soto', email: 'ti@clinica-santarosa.test', role: 'ti' },
  { empresa: 'clinica', username: 'Patricia Gómez', email: 'recepcion@clinica-santarosa.test', role: 'user' },

  { empresa: 'pachacamac', username: 'Raúl Medina', email: 'admin@pachacamac.test', role: 'admin' },
  { empresa: 'pachacamac', username: 'Sofía Chávez', email: 'ti@pachacamac.test', role: 'ti' },
  { empresa: 'pachacamac', username: 'Elena Ruiz', email: 'contabilidad@pachacamac.test', role: 'user' },
];

export interface TicketDemo {
  empresa: ClaveEmpresa;
  creador: string; // correo
  ti?: string; // correo del agente asignado
  admin: string; // correo de quien asigna
  title: string;
  description: string;
  tipo: Tipo;
  categoria: `${Categoria}`;
  prioridad: Prioridad;
  estado: Estado;
  diasAtras: number;
  activoSerie?: string;
  servicioCodigo?: string;
  reabierto?: boolean;
  slaHoras?: number;
}

const A = 'admin@andina.test';
const C = 'admin@clinica-santarosa.test';
const P = 'admin@pachacamac.test';
const D = 'supervisora@danyris.test';

export const TICKETS_DEMO: TicketDemo[] = [
  // ── Comercial Andina del Sur ──
  {
    empresa: 'andina',
    creador: 'caja@andina.test',
    ti: 'ti@andina.test',
    admin: A,
    title: 'La impresora de caja no imprime a doble cara',
    description: 'Desde ayer la impresora HP de caja muestra el error 49 al imprimir comprobantes a doble cara.',
    tipo: 'incidencia',
    categoria: 'HARDWARE',
    prioridad: 'alta',
    estado: 'en proceso',
    diasAtras: 2,
    activoSerie: 'HP-M404-7X2K91',
    slaHoras: 72,
  },
  {
    empresa: 'andina',
    creador: 'caja@andina.test',
    ti: 'ti@andina.test',
    admin: A,
    title: 'Atasco recurrente de papel en impresora de caja',
    description: 'La impresora se atasca cada 20 hojas aproximadamente.',
    tipo: 'incidencia',
    categoria: 'HARDWARE',
    prioridad: 'media',
    estado: 'completado',
    diasAtras: 41,
    activoSerie: 'HP-M404-7X2K91',
  },
  {
    empresa: 'andina',
    creador: 'almacen@andina.test',
    ti: 'ti@andina.test',
    admin: A,
    title: 'Impresora HP muestra mensaje de tóner bajo con cartucho nuevo',
    description: 'Se cambió el cartucho y sigue indicando tóner bajo.',
    tipo: 'incidencia',
    categoria: 'HARDWARE',
    prioridad: 'bajo',
    estado: 'completado',
    diasAtras: 25,
    activoSerie: 'HP-M404-7X2K91',
  },
  {
    empresa: 'andina',
    creador: 'almacen@andina.test',
    ti: 'ti@andina.test',
    admin: A,
    title: 'Laptop de almacén no reconoce el lector de códigos',
    description: 'El lector USB funciona en otras PC pero no en la ThinkPad de almacén.',
    tipo: 'incidencia',
    categoria: 'HARDWARE',
    prioridad: 'media',
    estado: 'resuelto',
    diasAtras: 6,
    activoSerie: 'LEN-E14-PF3A8Z',
  },
  {
    empresa: 'andina',
    creador: 'caja@andina.test',
    admin: A,
    title: 'Solicitud de instalación de sistema de facturación',
    description: 'Requerimos instalar el cliente del sistema de facturación electrónica en la PC de caja 2.',
    tipo: 'requerimiento',
    categoria: 'SOFTWARE',
    prioridad: 'media',
    estado: 'no iniciado',
    diasAtras: 1,
  },
  {
    empresa: 'andina',
    creador: 'almacen@andina.test',
    ti: 'ti@andina.test',
    admin: A,
    title: 'PC de oficina se reinicia sola',
    description: 'La Dell OptiPlex se reinicia varias veces al día sin aviso.',
    tipo: 'incidencia',
    categoria: 'HARDWARE',
    prioridad: 'alta',
    estado: 'asignado',
    diasAtras: 3,
    activoSerie: 'DELL-OPT-5JQ2W7',
    slaHoras: 48,
  },
  {
    empresa: 'andina',
    creador: 'caja@andina.test',
    ti: 'ti@andina.test',
    admin: A,
    title: 'Formulario de contacto de la web no envía correos',
    description: 'El formulario de la web corporativa muestra éxito pero no llega el correo.',
    tipo: 'incidencia',
    categoria: 'SOFTWARE',
    prioridad: 'alta',
    estado: 'en proceso',
    diasAtras: 4,
    servicioCodigo: 'SRV-2026-001',
    reabierto: true,
  },
  {
    empresa: 'andina',
    creador: 'almacen@andina.test',
    ti: 'ti@andina.test',
    admin: A,
    title: 'Switch de almacén con luces intermitentes',
    description: 'Los puertos 3 y 4 del switch parpadean en ámbar y se pierde la conexión.',
    tipo: 'incidencia',
    categoria: 'REDES',
    prioridad: 'muy_alta',
    estado: 'completado',
    diasAtras: 52,
    activoSerie: 'TPL-SG108-2201',
  },
  {
    empresa: 'andina',
    creador: 'caja@andina.test',
    admin: A,
    title: 'Consulta sobre garantía de impresora Epson',
    description: '¿La garantía de la Epson cubre el cabezal de impresión?',
    tipo: 'consulta',
    categoria: 'OTROS',
    prioridad: 'muy_bajo',
    estado: 'no iniciado',
    diasAtras: 0,
    activoSerie: 'EPS-L3250-X9K4',
  },

  // ── Clínica Santa Rosa de Lurín ──
  {
    empresa: 'clinica',
    creador: 'recepcion@clinica-santarosa.test',
    ti: 'ti@clinica-santarosa.test',
    admin: C,
    title: 'Laptop de admisión con pantalla parpadeante',
    description: 'La Lenovo V15 de admisión parpadea al abrir el sistema de citas.',
    tipo: 'incidencia',
    categoria: 'HARDWARE',
    prioridad: 'alta',
    estado: 'en proceso',
    diasAtras: 5,
    activoSerie: 'LEN-V15-R7T2K1',
    slaHoras: 168,
  },
  {
    empresa: 'clinica',
    creador: 'recepcion@clinica-santarosa.test',
    ti: 'ti@clinica-santarosa.test',
    admin: C,
    title: 'Laptop de admisión no carga la batería',
    description: 'El indicador de carga no se enciende con el cargador original.',
    tipo: 'incidencia',
    categoria: 'HARDWARE',
    prioridad: 'media',
    estado: 'completado',
    diasAtras: 33,
    activoSerie: 'LEN-V15-R7T2K1',
  },
  {
    empresa: 'clinica',
    creador: 'recepcion@clinica-santarosa.test',
    ti: 'ti@clinica-santarosa.test',
    admin: C,
    title: 'Sin conexión a internet en consultorios del 2.° piso',
    description: 'Desde la mañana los consultorios 201 a 205 no tienen internet.',
    tipo: 'incidencia',
    categoria: 'REDES',
    prioridad: 'muy_alta',
    estado: 'resuelto',
    diasAtras: 1,
    activoSerie: 'MKT-HAP-AC2-99',
  },
  {
    empresa: 'clinica',
    creador: 'recepcion@clinica-santarosa.test',
    ti: 'ti@clinica-santarosa.test',
    admin: C,
    title: 'Caída intermitente de la red LAN de la sede',
    description: 'La red implementada presenta cortes de 1 a 2 minutos varias veces al día.',
    tipo: 'incidencia',
    categoria: 'REDES',
    prioridad: 'alta',
    estado: 'asignado',
    diasAtras: 2,
    servicioCodigo: 'SRV-2026-002',
  },
  {
    empresa: 'clinica',
    creador: 'admin@clinica-santarosa.test',
    admin: C,
    title: 'Configurar segundo monitor en farmacia',
    description: 'Se requiere configurar un monitor adicional para el puesto de farmacia.',
    tipo: 'requerimiento',
    categoria: 'HARDWARE',
    prioridad: 'bajo',
    estado: 'no iniciado',
    diasAtras: 2,
    activoSerie: 'LG-24MP-5512',
  },
  {
    empresa: 'clinica',
    creador: 'recepcion@clinica-santarosa.test',
    ti: 'ti@clinica-santarosa.test',
    admin: C,
    title: 'Impresora Brother no imprime recetas',
    description: 'La impresora de recetas no responde aunque está encendida.',
    tipo: 'incidencia',
    categoria: 'HARDWARE',
    prioridad: 'media',
    estado: 'completado',
    diasAtras: 58,
    activoSerie: 'BRO-HL1212-77Q',
  },
  {
    empresa: 'clinica',
    creador: 'recepcion@clinica-santarosa.test',
    ti: 'ti@clinica-santarosa.test',
    admin: C,
    title: 'PC de laboratorio lenta al abrir resultados',
    description: 'La HP ProDesk demora más de 2 minutos en abrir los resultados en PDF.',
    tipo: 'incidencia',
    categoria: 'SOFTWARE',
    prioridad: 'media',
    estado: 'en proceso',
    diasAtras: 8,
    activoSerie: 'HP-PRO400-8Z1M5Q',
  },

  // ── Inversiones Pachacámac ──
  {
    empresa: 'pachacamac',
    creador: 'contabilidad@pachacamac.test',
    ti: 'ti@pachacamac.test',
    admin: P,
    title: 'Servidor de archivos sin acceso desde contabilidad',
    description: 'No se puede acceder a la carpeta compartida del servidor Dell.',
    tipo: 'incidencia',
    categoria: 'REDES',
    prioridad: 'muy_alta',
    estado: 'resuelto',
    diasAtras: 3,
    activoSerie: 'DELL-PE-T150-01',
    slaHoras: 8,
  },
  {
    empresa: 'pachacamac',
    creador: 'contabilidad@pachacamac.test',
    ti: 'ti@pachacamac.test',
    admin: P,
    title: 'Laptop Asus con teclado que no responde',
    description: 'Varias teclas de la fila superior no responden.',
    tipo: 'incidencia',
    categoria: 'HARDWARE',
    prioridad: 'media',
    estado: 'completado',
    diasAtras: 20,
    activoSerie: 'ASUS-X515-K2P9',
  },
  {
    empresa: 'pachacamac',
    creador: 'contabilidad@pachacamac.test',
    admin: P,
    title: 'Impresora Canon imprime con rayas',
    description: 'Las impresiones salen con rayas horizontales.',
    tipo: 'incidencia',
    categoria: 'HARDWARE',
    prioridad: 'bajo',
    estado: 'no iniciado',
    diasAtras: 1,
    activoSerie: 'CAN-G3110-55A',
  },
  {
    empresa: 'pachacamac',
    creador: 'contabilidad@pachacamac.test',
    ti: 'ti@pachacamac.test',
    admin: P,
    title: 'Actualizar antivirus en equipos de contabilidad',
    description: 'Renovar la licencia y actualizar el antivirus en los 3 equipos del área.',
    tipo: 'requerimiento',
    categoria: 'MANTENIMIENTO',
    prioridad: 'media',
    estado: 'en proceso',
    diasAtras: 9,
    servicioCodigo: 'SRV-2026-003',
  },

  // ── Danyris (soporte interno: Marketing, Ventas, Logística → TI) ──
  {
    empresa: 'danyris',
    creador: 'marketing@danyris.test',
    ti: 'soporte1@danyris.test',
    admin: D,
    title: 'Instalar Adobe Illustrator en laptop de marketing',
    description: 'Se requiere la suite de diseño para la campaña de fin de año.',
    tipo: 'requerimiento',
    categoria: 'SOFTWARE',
    prioridad: 'media',
    estado: 'completado',
    diasAtras: 15,
    activoSerie: 'LEN-T14-DNY001',
  },
  {
    empresa: 'danyris',
    creador: 'ventas@danyris.test',
    ti: 'soporte2@danyris.test',
    admin: D,
    title: 'Impresora de administración atasca papel',
    description: 'La HP M428 de administración atasca papel en la bandeja 2.',
    tipo: 'incidencia',
    categoria: 'HARDWARE',
    prioridad: 'alta',
    estado: 'en proceso',
    diasAtras: 2,
    activoSerie: 'HP-M428-DNY002',
    slaHoras: 96,
  },
  {
    empresa: 'danyris',
    creador: 'logistica@danyris.test',
    ti: 'soporte1@danyris.test',
    admin: D,
    title: 'Puerto del switch principal sin enlace',
    description: 'El puerto 12 del switch Cisco no levanta enlace con el almacén.',
    tipo: 'incidencia',
    categoria: 'REDES',
    prioridad: 'alta',
    estado: 'resuelto',
    diasAtras: 4,
    activoSerie: 'CISCO-CBS250-DNY3',
  },
  {
    empresa: 'danyris',
    creador: 'logistica@danyris.test',
    admin: D,
    title: 'Crear usuario para nuevo practicante de logística',
    description: 'Crear cuenta de correo y acceso al sistema de inventario.',
    tipo: 'requerimiento',
    categoria: 'OTROS',
    prioridad: 'bajo',
    estado: 'no iniciado',
    diasAtras: 0,
  },
  {
    empresa: 'danyris',
    creador: 'ventas@danyris.test',
    ti: 'soporte2@danyris.test',
    admin: D,
    title: 'Error al exportar reporte de ventas a Excel',
    description: 'El sistema muestra error 500 al exportar el reporte mensual.',
    tipo: 'incidencia',
    categoria: 'SOFTWARE',
    prioridad: 'media',
    estado: 'asignado',
    diasAtras: 1,
  },
  {
    empresa: 'danyris',
    creador: 'marketing@danyris.test',
    ti: 'soporte1@danyris.test',
    admin: D,
    title: 'Consulta sobre respaldo de archivos de diseño',
    description: '¿Con qué frecuencia se respaldan los archivos de la carpeta de diseño?',
    tipo: 'consulta',
    categoria: 'OTROS',
    prioridad: 'muy_bajo',
    estado: 'completado',
    diasAtras: 30,
  },
];
