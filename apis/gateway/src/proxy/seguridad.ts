import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import * as jwt from 'jsonwebtoken';
import { JwksClient } from 'jwks-rsa';
import { enviarProblema } from '../common/http';
import type { ConfigGateway } from '../configuracion';

/**
 * Autenticación centralizada (RF-01, control 8.5): antes de enrutar valida el token de acceso de Keycloak
 * — firma RS256 con las claves públicas del realm (JWKS con caché y rotación), emisor, audiencia
 * "danyris-api" y vencimiento —. Se rechaza cualquier otro algoritmo ("none", HS256…).
 * Todas las rutas de negocio exigen token: el inicio de sesión ya no pasa por la API, lo hace Keycloak.
 * Los servicios vuelven a validar el token (defensa en profundidad) y aplican la autorización.
 */
export function autenticacion(cfg: ConfigGateway) {
  const jwks = new JwksClient({
    jwksUri: cfg.oidc.jwksUri,
    cache: true,
    cacheMaxAge: 600_000,
    rateLimit: true,
    jwksRequestsPerMinute: 10,
  });
  const clave: jwt.GetPublicKeyOrSecret = (cabecera, listo) => {
    jwks.getSigningKey(cabecera.kid).then(
      (k) => listo(null, k.getPublicKey()),
      (e) => listo(e),
    );
  };
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'OPTIONS') return next();
    const cabecera = req.header('authorization') ?? '';
    const [esquema, token] = cabecera.split(' ');
    if (esquema?.toLowerCase() !== 'bearer' || !token) {
      return enviarProblema(
        req,
        res,
        'no-autenticado',
        'Se requiere un token de acceso de Keycloak (cabecera Authorization: Bearer <token>).',
      );
    }
    jwt.verify(
      token,
      clave,
      { issuer: cfg.oidc.emisor, audience: cfg.oidc.audiencia, algorithms: ['RS256'] },
      (e, claims) => {
        if (e) {
          return enviarProblema(
            req,
            res,
            'no-autenticado',
            e.name === 'TokenExpiredError'
              ? 'El token de acceso venció. Inicie sesión nuevamente.'
              : 'El token de acceso no es válido.',
          );
        }
        (req as any).usuario = claims;
        next();
      },
    );
  };
}

/**
 * Limitación de la tasa de solicitudes (RNF-04, OWASP API4): 100 solicitudes por minuto por usuario
 * (claim sub del token). La protección contra fuerza bruta del inicio de sesión la aplica Keycloak.
 *
 * Cabeceras según el borrador vigente del IETF "RateLimit header fields for HTTP"
 * (draft-ietf-httpapi-ratelimit-headers-08 en adelante), en cada respuesta:
 *   RateLimit-Policy: "por-usuario"; q=100; w=60 → cuota (q) de solicitudes por ventana (w, segundos)
 *   RateLimit: "por-usuario"; r=97; t=42  → restantes (r) y segundos hasta reiniciar (t)
 * Al superarlo: 429 problem+json y Retry-After (RFC 9110 §10.2.3) con los segundos de espera.
 */
export function limitadores(cfg: ConfigGateway) {
  const manejador = (req: Request, res: Response) => {
    res.setHeader('Retry-After', String(Math.ceil(((req as any).rateLimit?.resetTime - Date.now()) / 1000) || 60));
    enviarProblema(
      req,
      res,
      'limite-excedido',
      'Se superó el límite de solicitudes por minuto. Intente nuevamente en unos segundos.',
    );
  };
  const general = rateLimit({
    windowMs: 60_000,
    limit: cfg.limite.porMinuto,
    standardHeaders: 'draft-8',
    identifier: 'por-usuario',
    legacyHeaders: false,
    keyGenerator: (req) => ((req as any).usuario?.sub ? `u:${(req as any).usuario.sub}` : `ip:${req.ip}`),
    handler: manejador,
  });
  return { general };
}
