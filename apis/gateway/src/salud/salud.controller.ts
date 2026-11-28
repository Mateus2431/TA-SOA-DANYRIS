import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { cargarConfiguracion } from '../configuracion';

/**
 * Salud agregada (RF-19): el gateway consulta /health de cada servicio y el JWKS de Keycloak con un
 * tiempo de espera corto.
 * 200 si todos responden ("degradado" si solo falla un servicio opcional); 503 si cae uno obligatorio.
 */
@Controller('health')
export class SaludController {
  private readonly cfg = cargarConfiguracion();
  /** Servicios de dominio + Keycloak (sus claves públicas, JWKS): sin ellas no se puede validar ningún token. */
  private readonly servicios = [
    ...this.cfg.servicios.map((s) => ({ nombre: s.nombre, url: `${s.url}/health`, opcional: Boolean(s.opcional) })),
    { nombre: 'keycloak', url: this.cfg.oidc.jwksUri, opcional: false },
  ];

  @Get()
  async verificar(@Res() res: Response) {
    const resultados = await Promise.all(
      this.servicios.map(async (s) => {
        const inicio = Date.now();
        try {
          const r = await fetch(s.url, { signal: AbortSignal.timeout(2000) });
          return [
            s.nombre,
            {
              status: r.ok ? 'up' : 'down',
              latenciaMs: Date.now() - inicio,
              ...(s.opcional ? { opcional: true } : {}),
            },
          ] as const;
        } catch {
          return [
            s.nombre,
            { status: 'down', latenciaMs: Date.now() - inicio, ...(s.opcional ? { opcional: true } : {}) },
          ] as const;
        }
      }),
    );
    const detalles = Object.fromEntries([['gateway', { status: 'up' }], ...resultados]);
    // Un servicio opcional caído (grafo de conocimiento) degrada el sistema pero no lo detiene.
    const ok = resultados.every(([, r]) => r.status === 'up' || ('opcional' in r && r.opcional));
    const completo = resultados.every(([, r]) => r.status === 'up');
    res.status(ok ? 200 : 503).json({ status: ok ? (completo ? 'ok' : 'degradado') : 'error', details: detalles });
  }
}
