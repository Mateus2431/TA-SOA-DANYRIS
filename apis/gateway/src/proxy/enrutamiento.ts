import type { NextFunction, Request, Response } from 'express';
import { createProxyMiddleware, type RequestHandler } from 'http-proxy-middleware';
import { enviarProblema } from '../common/http';
import type { ConfigGateway, Ruta } from '../configuracion';

/**
 * Enrutamiento por recurso: /api/v1/{recurso}/... se reenvía al servicio dueño del recurso.
 * El cuerpo se transmite tal cual (streaming), incluidos los archivos multipart.
 * Si el servicio no responde: 503 (caído) o 504 (tiempo agotado), siempre en formato RFC 9457.
 */
export function enrutador(cfg: ConfigGateway) {
  const proxies = new Map<string, { ruta: Ruta; proxy: RequestHandler }>();

  for (const ruta of cfg.servicios) {
    const proxy = createProxyMiddleware<Request, Response>({
      target: ruta.url,
      changeOrigin: true,
      xfwd: true,
      // Solo se limita la espera al servicio; `timeout` cortaría el socket del consumidor sin responder 504.
      proxyTimeout: cfg.proxyTimeoutMs,
      // Express quita el punto de montaje; se restituye la ruta original completa.
      pathRewrite: (_path, req) => req.originalUrl,
      on: {
        proxyReq: (proxyReq, req) => {
          proxyReq.setHeader('X-Request-Id', (req as any).requestId);
        },
        proxyRes: (proxyRes) => {
          // El gateway es la única autoridad CORS frente al consumidor.
          for (const h of Object.keys(proxyRes.headers)) {
            if (h.startsWith('access-control-')) delete proxyRes.headers[h];
          }
        },
        error: (err, req, res) => {
          const codigo = (err as NodeJS.ErrnoException).code;
          const agotado = codigo === 'ECONNRESET' || codigo === 'ETIMEDOUT' || /timeout/i.test(err.message);
          console.error(
            JSON.stringify({
              nivel: 'error',
              componente: 'gateway',
              requestId: (req as any).requestId,
              destino: ruta.nombre,
              codigo,
              mensaje: err.message,
            }),
          );
          const r = res as Response;
          if (typeof (r as any).status !== 'function') return; // conexión de socket, no HTTP
          if (agotado)
            enviarProblema(req as Request, r, 'tiempo-agotado', `El servicio de ${ruta.nombre} no respondió a tiempo.`);
          else
            enviarProblema(
              req as Request,
              r,
              'servicio-no-disponible',
              `El servicio de ${ruta.nombre} no está disponible en este momento.`,
            );
        },
      },
    });
    for (const recurso of ruta.recursos) proxies.set(recurso, { ruta, proxy });
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const m = /^\/api\/v1\/([^/?]+)/.exec(req.originalUrl);
    const destino = m && proxies.get(m[1]);
    if (!destino) {
      return enviarProblema(req, res, 'no-encontrado', 'La ruta solicitada no existe en esta versión de la API.');
    }
    (req as any).destino = destino.ruta.nombre;
    return destino.proxy(req, res, next);
  };
}
