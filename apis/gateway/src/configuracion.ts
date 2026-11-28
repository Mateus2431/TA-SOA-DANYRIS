/** Configuración del API Gateway a partir de variables de entorno. */
export interface Ruta {
  /** Prefijos de recurso bajo /api/v1 que atiende el servicio. */
  recursos: string[];
  nombre: string;
  url: string;
  /** Si está caído, el sistema sigue operando (degradación controlada): no vuelve 503 la salud agregada. */
  opcional?: boolean;
}

export interface ConfigGateway {
  puerto: number;
  /** Puerto HTTP que solo redirige a HTTPS (cuando el gateway usa TLS). */
  puertoRedireccion?: number;
  /** Tokens de acceso de Keycloak: emisor (URL pública del realm), JWKS (puede ser la URL interna) y audiencia. */
  oidc: { emisor: string; jwksUri: string; audiencia: string; clienteSwagger: string };
  servicios: Ruta[];
  limite: { porMinuto: number };
  proxyTimeoutMs: number;
  cors: string[];
}

export function cargarConfiguracion(): ConfigGateway {
  try {
    process.loadEnvFile(); // lee .env si existe (Node 22); en Docker las variables vienen del entorno
  } catch {
    /* sin archivo .env */
  }
  const env = process.env;
  const emisor = (env.OIDC_ISSUER ?? 'http://localhost:8080/realms/danyris').replace(/\/+$/, '');
  const limpiar = (u: string) => u.replace(/\/+$/, '');
  return {
    puerto: parseInt(env.PORT ?? '3000', 10),
    puertoRedireccion: env.HTTP_REDIRECT_PORT ? parseInt(env.HTTP_REDIRECT_PORT, 10) : undefined,
    oidc: {
      emisor,
      jwksUri: env.OIDC_JWKS_URI ?? `${emisor}/protocol/openid-connect/certs`,
      audiencia: env.OIDC_AUDIENCE ?? 'danyris-api',
      clienteSwagger: env.OIDC_SWAGGER_CLIENT_ID ?? 'danyris-swagger',
    },
    servicios: [
      {
        nombre: 'tickets',
        url: limpiar(env.TICKETS_SERVICE_URL ?? 'http://localhost:3001'),
        recursos: ['auth', 'empresas', 'usuarios', 'tickets', 'notificaciones'],
      },
      {
        nombre: 'clientes-activos',
        url: limpiar(env.ACTIVOS_SERVICE_URL ?? 'http://localhost:3002'),
        recursos: ['clientes', 'proveedores', 'activos', 'servicios', 'garantias', 'importaciones'],
      },
      {
        nombre: 'semantica',
        url: limpiar(env.SEMANTICA_SERVICE_URL ?? 'http://localhost:3003'),
        recursos: ['semantica'],
        opcional: true,
      },
    ],
    limite: {
      porMinuto: parseInt(env.RATE_LIMIT_PER_MINUTE ?? '100', 10),
    },
    proxyTimeoutMs: parseInt(env.PROXY_TIMEOUT_MS ?? '15000', 10),
    cors: (env.CORS_ORIGINS ?? 'http://localhost:4000')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  };
}
