/**
 * Datos FICTICIOS de demostración. Representan lo que hoy está en las hojas de Ventas,
 * Logística y Administración ya normalizado (RUC, número de serie, código de servicio).
 * Las fechas son relativas al día de carga para que siempre haya garantías vigentes,
 * vencidas y por vencer. Los RUC y series coinciden con la semilla del Servicio de Tickets.
 */
import type { TipoActivo } from '../activos/activo.entity';
import type { OrigenGarantia } from '../garantias/garantia.entity';
import type { EstadoServicio, TipoServicio } from '../servicios/servicio.entity';

export const CLIENTES_DEMO = [
  {
    ruc: '20601548721',
    razonSocial: 'Soluciones Tecnológicas Danyris S.A.C.',
    direccion: 'Calle Víctor Jara Mz. R Lt. 6, Lurín',
    contactoNombre: 'Valeria Campos',
    contactoEmail: 'supervisora@danyris.test',
    contactoTelefono: '014305566',
  },
  {
    ruc: '20512345678',
    razonSocial: 'Comercial Andina del Sur S.A.C.',
    direccion: 'Av. San Pedro 450, Lurín',
    contactoNombre: 'María Salazar',
    contactoEmail: 'admin@andina.test',
    contactoTelefono: '014301122',
  },
  {
    ruc: '20498765432',
    razonSocial: 'Clínica Santa Rosa de Lurín S.A.C.',
    direccion: 'Jr. Los Jazmines 210, Lurín',
    contactoNombre: 'Héctor Rojas',
    contactoEmail: 'admin@clinica-santarosa.test',
    contactoTelefono: '014307788',
  },
  {
    ruc: '20545678901',
    razonSocial: 'Inversiones Pachacámac E.I.R.L.',
    direccion: 'Av. Paul Poblet 1200, Pachacámac',
    contactoNombre: 'Raúl Medina',
    contactoEmail: 'admin@pachacamac.test',
    contactoTelefono: '014309900',
  },
  {
    ruc: '20587654321',
    razonSocial: 'Ferretería El Progreso S.A.C.',
    direccion: 'Av. Industrial 88, Villa El Salvador',
    contactoNombre: 'Óscar Lazo',
    contactoEmail: 'compras@elprogreso.test',
    contactoTelefono: '012881234',
  },
];

export const PROVEEDORES_DEMO = [
  {
    ruc: '20100123456',
    razonSocial: 'Distribuidora Tech Perú S.A.C.',
    contactoEmail: 'ventas@techperu.test',
    telefono: '014445566',
  },
  {
    ruc: '20203456789',
    razonSocial: 'Importaciones CompuLima S.R.L.',
    contactoEmail: 'pedidos@compulima.test',
    telefono: '013337788',
  },
  {
    ruc: '20304567890',
    razonSocial: 'Redes y Cableado Pacífico S.A.C.',
    contactoEmail: 'contacto@redespacifico.test',
    telefono: '012229900',
  },
];

export interface ActivoDemo {
  serie: string;
  tipo: TipoActivo;
  marca: string;
  modelo: string;
  clienteRuc: string;
  proveedorRuc: string;
  mesesDesdeVenta: number;
  comprobante: string;
  observaciones?: string;
  /** Garantías: [origen, meses de duración desde la venta, cobertura]. */
  garantias: [OrigenGarantia, number, string][];
}

const VENTA = 'Garantía Danyris: soporte, partes y mano de obra';
const FABRICA = 'Garantía de fábrica del fabricante';

export const ACTIVOS_DEMO: ActivoDemo[] = [
  // Comercial Andina del Sur
  {
    serie: 'HP-M404-7X2K91',
    tipo: 'IMPRESORA',
    marca: 'HP',
    modelo: 'LaserJet Pro M404dn',
    clienteRuc: '20512345678',
    proveedorRuc: '20100123456',
    mesesDesdeVenta: 11,
    comprobante: 'F001-000231',
    observaciones: 'Área de caja',
    garantias: [['VENTA', 12, VENTA]],
  },
  {
    serie: 'LEN-E14-PF3A8Z',
    tipo: 'LAPTOP',
    marca: 'Lenovo',
    modelo: 'ThinkPad E14 Gen 5',
    clienteRuc: '20512345678',
    proveedorRuc: '20203456789',
    mesesDesdeVenta: 4,
    comprobante: 'F001-000310',
    observaciones: 'Almacén',
    garantias: [
      ['VENTA', 12, VENTA],
      ['PROVEEDOR', 24, FABRICA],
    ],
  },
  {
    serie: 'DELL-OPT-5JQ2W7',
    tipo: 'DESKTOP',
    marca: 'Dell',
    modelo: 'OptiPlex 3000',
    clienteRuc: '20512345678',
    proveedorRuc: '20100123456',
    mesesDesdeVenta: 26,
    comprobante: 'F001-000102',
    garantias: [['VENTA', 24, VENTA]],
  },
  {
    serie: 'EPS-L3250-X9K4',
    tipo: 'IMPRESORA',
    marca: 'Epson',
    modelo: 'EcoTank L3250',
    clienteRuc: '20512345678',
    proveedorRuc: '20203456789',
    mesesDesdeVenta: 2,
    comprobante: 'F001-000345',
    garantias: [['VENTA', 12, VENTA]],
  },
  {
    serie: 'TPL-SG108-2201',
    tipo: 'SWITCH',
    marca: 'TP-Link',
    modelo: 'TL-SG108',
    clienteRuc: '20512345678',
    proveedorRuc: '20304567890',
    mesesDesdeVenta: 14,
    comprobante: 'F001-000188',
    garantias: [['VENTA', 12, VENTA]],
  },
  // Clínica Santa Rosa de Lurín
  {
    serie: 'HP-PRO400-8Z1M5Q',
    tipo: 'DESKTOP',
    marca: 'HP',
    modelo: 'ProDesk 400 G9',
    clienteRuc: '20498765432',
    proveedorRuc: '20100123456',
    mesesDesdeVenta: 6,
    comprobante: 'F001-000290',
    observaciones: 'Laboratorio',
    garantias: [['PROVEEDOR', 36, FABRICA]],
  },
  {
    serie: 'LEN-V15-R7T2K1',
    tipo: 'LAPTOP',
    marca: 'Lenovo',
    modelo: 'V15 G4',
    clienteRuc: '20498765432',
    proveedorRuc: '20203456789',
    mesesDesdeVenta: 11.5,
    comprobante: 'F001-000245',
    observaciones: 'Admisión',
    garantias: [['VENTA', 12, VENTA]],
  },
  {
    serie: 'BRO-HL1212-77Q',
    tipo: 'IMPRESORA',
    marca: 'Brother',
    modelo: 'HL-1212W',
    clienteRuc: '20498765432',
    proveedorRuc: '20203456789',
    mesesDesdeVenta: 30,
    comprobante: 'F001-000055',
    garantias: [['VENTA', 12, VENTA]],
  },
  {
    serie: 'MKT-HAP-AC2-99',
    tipo: 'ROUTER',
    marca: 'MikroTik',
    modelo: 'hAP ac2',
    clienteRuc: '20498765432',
    proveedorRuc: '20304567890',
    mesesDesdeVenta: 8,
    comprobante: 'F001-000270',
    garantias: [['VENTA', 12, VENTA]],
  },
  {
    serie: 'LG-24MP-5512',
    tipo: 'MONITOR',
    marca: 'LG',
    modelo: '24MP400',
    clienteRuc: '20498765432',
    proveedorRuc: '20100123456',
    mesesDesdeVenta: 3,
    comprobante: 'F001-000330',
    garantias: [['VENTA', 12, VENTA]],
  },
  // Inversiones Pachacámac
  {
    serie: 'ASUS-X515-K2P9',
    tipo: 'LAPTOP',
    marca: 'Asus',
    modelo: 'Vivobook X515',
    clienteRuc: '20545678901',
    proveedorRuc: '20203456789',
    mesesDesdeVenta: 10,
    comprobante: 'F001-000260',
    garantias: [['VENTA', 12, VENTA]],
  },
  {
    serie: 'CAN-G3110-55A',
    tipo: 'IMPRESORA',
    marca: 'Canon',
    modelo: 'Pixma G3110',
    clienteRuc: '20545678901',
    proveedorRuc: '20100123456',
    mesesDesdeVenta: 18,
    comprobante: 'F001-000140',
    garantias: [['VENTA', 12, VENTA]],
  },
  {
    serie: 'DELL-PE-T150-01',
    tipo: 'SERVIDOR',
    marca: 'Dell',
    modelo: 'PowerEdge T150',
    clienteRuc: '20545678901',
    proveedorRuc: '20100123456',
    mesesDesdeVenta: 5,
    comprobante: 'F001-000300',
    observaciones: 'Servidor de archivos',
    garantias: [['PROVEEDOR', 36, 'ProSupport del fabricante, atención al siguiente día hábil']],
  },
  // Danyris (equipos internos)
  {
    serie: 'LEN-T14-DNY001',
    tipo: 'LAPTOP',
    marca: 'Lenovo',
    modelo: 'ThinkPad T14 Gen 4',
    clienteRuc: '20601548721',
    proveedorRuc: '20203456789',
    mesesDesdeVenta: 7,
    comprobante: 'INT-0001',
    observaciones: 'Marketing',
    garantias: [['PROVEEDOR', 12, FABRICA]],
  },
  {
    serie: 'HP-M428-DNY002',
    tipo: 'IMPRESORA',
    marca: 'HP',
    modelo: 'LaserJet Pro M428fdw',
    clienteRuc: '20601548721',
    proveedorRuc: '20100123456',
    mesesDesdeVenta: 12.5,
    comprobante: 'INT-0002',
    observaciones: 'Administración',
    garantias: [['PROVEEDOR', 12, FABRICA]],
  },
  {
    serie: 'CISCO-CBS250-DNY3',
    tipo: 'SWITCH',
    marca: 'Cisco',
    modelo: 'CBS250-24T-4G',
    clienteRuc: '20601548721',
    proveedorRuc: '20304567890',
    mesesDesdeVenta: 9,
    comprobante: 'INT-0003',
    garantias: [['PROVEEDOR', 24, FABRICA]],
  },
  // Ferretería El Progreso (cliente sin usuarios en el sistema de tickets)
  {
    serie: 'HP-250G9-FP01',
    tipo: 'LAPTOP',
    marca: 'HP',
    modelo: '250 G9',
    clienteRuc: '20587654321',
    proveedorRuc: '20100123456',
    mesesDesdeVenta: 1,
    comprobante: 'F001-000350',
    garantias: [['VENTA', 12, VENTA]],
  },
];

export interface ServicioDemo {
  codigo: string;
  nombre: string;
  tipo: TipoServicio;
  clienteRuc: string;
  inicioMesesAtras: number;
  finMesesAtras: number | null;
  estado: EstadoServicio;
  descripcion: string;
  /** Garantía contractual: meses desde el fin del servicio. */
  garantiaMeses?: number;
}

export const SERVICIOS_DEMO: ServicioDemo[] = [
  {
    codigo: 'SRV-2026-001',
    nombre: 'Desarrollo web corporativo',
    tipo: 'DESARROLLO_WEB',
    clienteRuc: '20512345678',
    inicioMesesAtras: 5,
    finMesesAtras: 1,
    estado: 'FINALIZADO',
    descripcion: 'Sitio web con catálogo y formulario de contacto',
    garantiaMeses: 3,
  },
  {
    codigo: 'SRV-2026-002',
    nombre: 'Implementación de red LAN - sede Lurín',
    tipo: 'REDES',
    clienteRuc: '20498765432',
    inicioMesesAtras: 8,
    finMesesAtras: 5.4,
    estado: 'FINALIZADO',
    descripcion: 'Cableado estructurado categoría 6 y configuración de VLAN',
    garantiaMeses: 6,
  },
  {
    codigo: 'SRV-2026-003',
    nombre: 'Soporte técnico mensual',
    tipo: 'SOPORTE_TECNICO',
    clienteRuc: '20545678901',
    inicioMesesAtras: 10,
    finMesesAtras: null,
    estado: 'ACTIVO',
    descripcion: 'Dos visitas al mes y atención remota',
  },
  {
    codigo: 'SRV-2026-004',
    nombre: 'Soporte técnico mensual',
    tipo: 'SOPORTE_TECNICO',
    clienteRuc: '20512345678',
    inicioMesesAtras: 6,
    finMesesAtras: null,
    estado: 'ACTIVO',
    descripcion: 'Atención remota en horario de oficina',
  },
];
