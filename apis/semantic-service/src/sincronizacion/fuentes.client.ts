import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { UsuarioActual } from '../auth/usuario-actual';
import { Problemas } from '../common/problema';
import type { Configuracion } from '../config/configuracion';

/**
 * Lee los datos de los servicios dueños (Tickets, Clientes y Activos) por su API REST, reenviando el token
 * del usuario: cada servicio aplica sus propias reglas de acceso y aislamiento por empresa, de modo que el
 * grafo de una empresa solo contiene lo que esa empresa puede ver. El servicio semántico no accede a bases
 * de datos ajenas (cada servicio es dueño de sus datos).
 */
@Injectable()
export class FuentesClient {
  private readonly cfg: Configuracion['fuentes'];

  constructor(config: ConfigService) {
    this.cfg = config.get<Configuracion>('app')!.fuentes;
  }

  private async obtener<T>(base: string, ruta: string, u: UsuarioActual): Promise<T> {
    let r: Response;
    try {
      r = await fetch(`${base}${ruta}`, {
        headers: { Authorization: `Bearer ${u.token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(this.cfg.timeoutMs),
      });
    } catch {
      throw Problemas.servicioNoDisponible(`No se pudo leer ${ruta} del servicio de origen.`);
    }
    if (r.status === 404) return null as T;
    if (!r.ok) throw Problemas.servicioNoDisponible(`El servicio de origen respondió ${r.status} al leer ${ruta}.`);
    return (await r.json()) as T;
  }

  /** Recorre todas las páginas de una colección (100 por página). */
  async todos<T>(origen: 'tickets' | 'activos', coleccion: string, u: UsuarioActual): Promise<T[]> {
    const base = this.cfg[origen];
    const items: T[] = [];
    for (let pagina = 1; pagina <= 200; pagina++) {
      const r = await this.obtener<{ data: T[]; meta: { totalPages?: number } }>(
        base,
        `/${coleccion}?page=${pagina}&limit=100`,
        u,
      );
      if (!r) break;
      items.push(...r.data);
      if (!r.meta?.totalPages || pagina >= r.meta.totalPages) break;
    }
    return items;
  }

  async uno<T>(origen: 'tickets' | 'activos', ruta: string, u: UsuarioActual): Promise<T | null> {
    const r = await this.obtener<{ data: T } | null>(this.cfg[origen], ruta, u);
    return r?.data ?? null;
  }
}
