import { createServer, Server } from 'http';

/**
 * Servicios de origen de prueba (Tickets y Clientes y Activos) con datos ficticios de dos empresas.
 * Responden según el token recibido (como los servicios reales): cada empresa ve solo lo suyo.
 * Registra qué Authorization recibió cada solicitud (para comprobar el reenvío del token).
 */
const hoy = new Date();
const dias = (n: number) => new Date(hoy.getTime() + n * 86_400_000).toISOString();
const dia = (n: number) => dias(n).slice(0, 10);

export const DATOS: Record<number, any> = {
  2: {
    empresa: { razonSocial: 'Comercial Andina del Sur S.A.C.', ruc: '20512345678' },
    clientes: [{ ruc: '20512345678', razonSocial: 'Comercial Andina del Sur S.A.C.' }],
    proveedores: [
      { ruc: '20100123456', razonSocial: 'Distribuidora Tech Perú S.A.C.' },
      { ruc: '20203456789', razonSocial: 'Importaciones CompuLima S.R.L.' },
    ],
    activos: [
      {
        serie: 'HP-M404-PRUEBA1',
        tipo: 'IMPRESORA',
        marca: 'HP',
        modelo: 'LaserJet Pro M404dn',
        clienteRuc: '20512345678',
        proveedorRuc: '20100123456',
        fechaVenta: dia(-200),
        comprobante: 'F001-1',
      },
      {
        serie: 'HP-M404-PRUEBA2',
        tipo: 'IMPRESORA',
        marca: 'HP',
        modelo: 'LaserJet Pro M404dn',
        clienteRuc: '20512345678',
        proveedorRuc: '20100123456',
        fechaVenta: dia(-900),
        comprobante: 'F001-2',
      },
      {
        serie: 'LEN-T14-PRUEBA3',
        tipo: 'LAPTOP',
        marca: 'Lenovo',
        modelo: 'ThinkPad T14',
        clienteRuc: '20512345678',
        proveedorRuc: '20203456789',
        fechaVenta: dia(-30),
        comprobante: 'F001-3',
      },
    ],
    servicios: [
      {
        codigo: 'SRV-PRUEBA-1',
        nombre: 'Soporte mensual',
        tipo: 'SOPORTE',
        clienteRuc: '20512345678',
        fechaInicio: dia(-60),
        fechaFin: dia(300),
        estado: 'EN_CURSO',
      },
    ],
    garantias: [
      {
        id: 1,
        activoSerie: 'HP-M404-PRUEBA1',
        servicioCodigo: null,
        origen: 'VENTA',
        fechaInicio: dia(-200),
        fechaFin: dia(165),
        cobertura: 'Partes y mano de obra',
      },
      {
        id: 2,
        activoSerie: 'HP-M404-PRUEBA2',
        servicioCodigo: null,
        origen: 'VENTA',
        fechaInicio: dia(-900),
        fechaFin: dia(-535),
        cobertura: 'Vencida',
      },
    ],
    tickets: [
      {
        id: 101,
        title: 'La impresora atasca el papel',
        status: 'en proceso',
        prioridad: 'alta',
        categoria: 'HARDWARE',
        tipo: 'incidencia',
        empresaId: 2,
        createdAt: dias(-2),
        updatedAt: dias(-1),
        activoSerie: 'HP-M404-PRUEBA1',
        creator: { id: 10, username: 'Karen Flores' },
        assignedTo: { id: 9, username: 'Diego Paredes' },
      },
      {
        id: 102,
        title: 'Impresora sin conexión de red',
        status: 'completado',
        prioridad: 'media',
        categoria: 'HARDWARE',
        tipo: 'incidencia',
        empresaId: 2,
        createdAt: dias(-10),
        updatedAt: dias(-8),
        confirmadoPorUsuario: true,
        activoSerie: 'HP-M404-PRUEBA2',
        creator: { id: 10, username: 'Karen Flores' },
      },
      {
        id: 103,
        title: 'Instalar programa contable',
        status: 'no iniciado',
        prioridad: 'bajo',
        categoria: 'SOFTWARE',
        tipo: 'requerimiento',
        empresaId: 2,
        createdAt: dias(-1),
        updatedAt: dias(-1),
        activoSerie: 'LEN-T14-PRUEBA3',
        creator: { id: 11, username: 'Luis Ramos' },
      },
      {
        id: 104,
        title: '¿Cómo cambio mi contraseña?',
        status: 'resuelto',
        prioridad: 'muy_bajo',
        categoria: 'OTROS',
        tipo: 'consulta',
        empresaId: 2,
        createdAt: dias(-3),
        updatedAt: dias(-3),
        creator: { id: 11, username: 'Luis Ramos' },
      },
      {
        id: 105,
        title: 'La impresora imprime manchada',
        status: 'asignado',
        prioridad: 'media',
        categoria: 'HARDWARE',
        tipo: 'incidencia',
        empresaId: 2,
        createdAt: dias(-1),
        updatedAt: dias(-1),
        activoSerie: 'HP-M404-PRUEBA1',
        creator: { id: 10, username: 'Karen Flores' },
      },
    ],
  },
  3: {
    empresa: { razonSocial: 'Clínica Santa Rosa de Lurín S.A.C.', ruc: '20498765432' },
    clientes: [{ ruc: '20498765432', razonSocial: 'Clínica Santa Rosa de Lurín S.A.C.' }],
    proveedores: [{ ruc: '20100123456', razonSocial: 'Distribuidora Tech Perú S.A.C.' }],
    activos: [
      {
        serie: 'EPS-L3250-CLIN',
        tipo: 'IMPRESORA',
        marca: 'Epson',
        modelo: 'EcoTank L3250',
        clienteRuc: '20498765432',
        proveedorRuc: '20100123456',
        fechaVenta: dia(-20),
        comprobante: 'F002-9',
      },
    ],
    servicios: [],
    garantias: [
      {
        id: 50,
        activoSerie: 'EPS-L3250-CLIN',
        servicioCodigo: null,
        origen: 'VENTA',
        fechaInicio: dia(-20),
        fechaFin: dia(345),
        cobertura: 'Partes',
      },
    ],
    tickets: [
      {
        id: 201,
        title: 'Historias clínicas: impresora no responde',
        status: 'no iniciado',
        prioridad: 'muy_alta',
        categoria: 'HARDWARE',
        tipo: 'incidencia',
        empresaId: 3,
        createdAt: dias(-1),
        updatedAt: dias(-1),
        activoSerie: 'EPS-L3250-CLIN',
        creator: { id: 20, username: 'Héctor Rojas' },
      },
    ],
  },
};

export class FuentesFalsas {
  static readonly PUERTO = 39131;
  autorizaciones: string[] = [];
  private servidor?: Server;

  async iniciar(empresaDe: (token: string) => number | null) {
    this.servidor = createServer((req, res) => {
      const auth = String(req.headers.authorization ?? '');
      this.autorizaciones.push(auth);
      const empresa = empresaDe(auth.replace(/^Bearer /, ''));
      const responder = (status: number, cuerpo: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(cuerpo));
      };
      if (!empresa) return responder(401, { status: 401 });
      const d = DATOS[empresa];
      const url = new URL(req.url!, 'http://x');
      const ruta = url.pathname.replace(/^\/api\/v1/, '');
      const pagina = Number(url.searchParams.get('page') ?? 1);
      const limite = Number(url.searchParams.get('limit') ?? 20);
      const lista = (items: unknown[]) =>
        responder(200, {
          data: items.slice((pagina - 1) * limite, pagina * limite),
          meta: { page: pagina, limit: limite, total: items.length, totalPages: Math.ceil(items.length / limite) },
        });
      if (ruta === '/auth/sesion') return responder(200, { data: { empresa: d.empresa } });
      const col = /^\/(tickets|clientes|proveedores|activos|servicios|garantias)$/.exec(ruta);
      if (col) return lista(d[col[1]]);
      const t = /^\/tickets\/(\d+)$/.exec(ruta);
      if (t) {
        const x = d.tickets.find((y: any) => y.id === Number(t[1]));
        return x ? responder(200, { data: x }) : responder(404, { status: 404 });
      }
      const a = /^\/activos\/([^/]+)(\/garantias)?$/.exec(ruta);
      if (a) {
        const serie = decodeURIComponent(a[1]);
        const x = d.activos.find((y: any) => y.serie === serie);
        if (!x) return responder(404, { status: 404 });
        return responder(200, { data: a[2] ? d.garantias.filter((g: any) => g.activoSerie === serie) : x });
      }
      responder(404, { status: 404 });
    });
    await new Promise<void>((ok) => this.servidor!.listen(FuentesFalsas.PUERTO, '127.0.0.1', ok));
  }

  async detener() {
    this.servidor?.closeAllConnections();
    await new Promise<void>((ok) => (this.servidor ? this.servidor.close(() => ok()) : ok()));
  }
}
