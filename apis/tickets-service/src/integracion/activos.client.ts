import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuracion } from '../config/configuracion';
import type { UsuarioActual } from '../auth/usuario-actual';

export type TipoRecurso = 'ACTIVO' | 'SERVICIO';

export type ResultadoVerificacion =
  | { estado: 'ok'; id: string }
  | { estado: 'no-encontrado' }
  | { estado: 'no-disponible'; motivo: string };

export interface GarantiaResumen {
  recurso: { tipo: TipoRecurso; id: string };
  fechaConsulta: string;
  enGarantia: boolean;
  fechaInicio: string | null;
  fechaFin: string | null;
  diasRestantes: number | null;
  cobertura: string | null;
}

export type ResultadoGarantia =
  | { estado: 'ok'; garantia: GarantiaResumen }
  | { estado: 'no-encontrado' }
  | { estado: 'no-disponible'; motivo: string };

/**
 * Cliente HTTP del Servicio de Clientes y Activos (consumo por contrato, sin acceso a su base de datos).
 * - Propaga el JWT del usuario, de modo que el otro servicio aplica sus propias reglas de acceso por RUC.
 * - Usa un tiempo de espera acotado; si el servicio no responde, devuelve "no-disponible" para que
 *   el Servicio de Tickets siga funcionando (degradación controlada, RNF-09).
 */
@Injectable()
export class ActivosClient {
  private readonly logger = new Logger('ActivosClient');
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    const cfg = config.get<Configuracion>('app')!.activos;
    this.baseUrl = cfg.url;
    this.timeoutMs = cfg.timeoutMs;
  }

  private ruta(tipo: TipoRecurso, id: string) {
    return `${tipo === 'ACTIVO' ? 'activos' : 'servicios'}/${encodeURIComponent(id)}`;
  }

  async verificar(
    tipo: TipoRecurso,
    id: string,
    usuario: UsuarioActual,
    requestId?: string,
  ): Promise<ResultadoVerificacion> {
    const r = await this.get(this.ruta(tipo, id), usuario, requestId);
    if (r.estado !== 'ok') return r;
    return { estado: 'ok', id: (r.cuerpo?.data?.serie ?? r.cuerpo?.data?.codigo ?? id) as string };
  }

  async garantia(
    tipo: TipoRecurso,
    id: string,
    usuario: UsuarioActual,
    requestId?: string,
  ): Promise<ResultadoGarantia> {
    const r = await this.get(`${this.ruta(tipo, id)}/garantia`, usuario, requestId);
    if (r.estado !== 'ok') return r;
    const d = r.cuerpo.data;
    return {
      estado: 'ok',
      garantia: {
        recurso: d.recurso,
        fechaConsulta: d.fechaConsulta,
        enGarantia: d.enGarantia,
        fechaInicio: d.fechaInicio,
        fechaFin: d.fechaFin,
        diasRestantes: d.diasRestantes,
        cobertura: d.cobertura,
      },
    };
  }

  private async get(
    ruta: string,
    usuario: UsuarioActual,
    requestId?: string,
  ): Promise<
    { estado: 'ok'; cuerpo: any } | { estado: 'no-encontrado' } | { estado: 'no-disponible'; motivo: string }
  > {
    const url = `${this.baseUrl}/${ruta}`;
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${usuario.token}`,
          Accept: 'application/json',
          ...(requestId ? { 'X-Request-Id': requestId } : {}),
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (res.status === 404) return { estado: 'no-encontrado' };
      if (!res.ok) {
        this.logger.warn(`GET ${url} respondió ${res.status} (requestId=${requestId})`);
        return { estado: 'no-disponible', motivo: `respondió HTTP ${res.status}` };
      }
      return { estado: 'ok', cuerpo: await res.json() };
    } catch (e) {
      const err = e as Error;
      const motivo = err.name === 'TimeoutError' ? `no respondió en ${this.timeoutMs} ms` : 'no está disponible';
      this.logger.warn(`GET ${url} falló: ${err.name} ${err.message} (requestId=${requestId})`);
      return { estado: 'no-disponible', motivo };
    }
  }
}
