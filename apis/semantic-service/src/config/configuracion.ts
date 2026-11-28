/**
 * Configuración del Servicio Semántico a partir de variables de entorno.
 */
export interface Configuracion {
  puerto: number;
  entorno: string;
  oidc: { emisor: string; jwksUri: string; audiencia: string };
  /** Almacén RDF con protocolo SPARQL 1.1 (Apache Jena Fuseki en Docker; servidor local de prueba sin Docker). */
  sparql: {
    /** URL del dataset, p. ej. http://fuseki:3030/danyris (consultas en /query, actualizaciones en /update, grafos en /data). */
    url: string;
    timeoutMs: number;
    /** Reintentos de las consultas (solo lectura) ante fallas de red o 5xx. */
    reintentos: number;
    /** Fallas consecutivas que abren el circuito y tiempo que permanece abierto (RNF-10). */
    umbralFallas: number;
    enfriamientoMs: number;
  };
  /** Servicios de origen de los datos (se consultan con el token del usuario que sincroniza). */
  fuentes: { tickets: string; activos: string; timeoutMs: number };
  cors: string[];
}

const sinBarra = (u: string) => u.replace(/\/+$/, '');

export default function configuracion(): { app: Configuracion } {
  const env = process.env;
  const emisor = sinBarra(env.OIDC_ISSUER ?? 'https://localhost:8443/realms/danyris');
  return {
    app: {
      puerto: parseInt(env.PORT ?? '3003', 10),
      entorno: env.NODE_ENV ?? 'development',
      oidc: {
        emisor,
        jwksUri: env.OIDC_JWKS_URI ?? `${emisor}/protocol/openid-connect/certs`,
        audiencia: env.OIDC_AUDIENCE ?? 'danyris-api',
      },
      sparql: {
        url: sinBarra(env.SPARQL_URL ?? 'http://localhost:3030/danyris'),
        timeoutMs: parseInt(env.SPARQL_TIMEOUT_MS ?? '4000', 10),
        reintentos: parseInt(env.SPARQL_REINTENTOS ?? '2', 10),
        umbralFallas: parseInt(env.SPARQL_UMBRAL_FALLAS ?? '3', 10),
        enfriamientoMs: parseInt(env.SPARQL_ENFRIAMIENTO_MS ?? '30000', 10),
      },
      fuentes: {
        tickets: sinBarra(env.TICKETS_URL ?? 'https://localhost:3001/api/v1'),
        activos: sinBarra(env.ACTIVOS_URL ?? 'https://localhost:3002/api/v1'),
        timeoutMs: parseInt(env.FUENTES_TIMEOUT_MS ?? '8000', 10),
      },
      cors: (env.CORS_ORIGINS ?? 'https://localhost:4443')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    },
  };
}
