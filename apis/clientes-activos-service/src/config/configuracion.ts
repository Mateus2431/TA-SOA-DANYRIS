import { readFileSync } from 'fs';

/**
 * Configuración del Servicio de Clientes y Activos a partir de variables de entorno.
 */
export interface Configuracion {
  puerto: number;
  entorno: string;
  baseDatos: {
    url?: string;
    host: string;
    puerto: number;
    usuario: string;
    password: string;
    nombre: string;
    ssl: boolean;
    /** Opciones TLS para el driver pg (undefined = sin TLS). */
    sslOpciones?: { rejectUnauthorized: boolean; ca?: string };
    sincronizar: boolean;
    crearSiNoExiste: boolean;
  };
  /** Validación de los tokens de acceso emitidos por Keycloak (OpenID Connect, RS256). */
  oidc: {
    emisor: string;
    jwksUri: string;
    audiencia: string;
  };
  importaciones: {
    maxBytes: number;
    maxFilas: number;
  };
  semilla: {
    demo: boolean;
  };
  cors: string[];
}

/** Lee un secreto desde VARIABLE_FILE (secreto de Docker montado como archivo) o desde VARIABLE. */
export function leerSecreto(nombre: string): string | undefined {
  const archivo = process.env[`${nombre}_FILE`];
  if (archivo) {
    try {
      return readFileSync(archivo, 'utf8').trim();
    } catch {
      throw new Error(`No se pudo leer el secreto ${nombre}_FILE=${archivo}.`);
    }
  }
  return process.env[nombre] || undefined;
}

const bool = (v: string | undefined, porDefecto: boolean) =>
  v === undefined || v === '' ? porDefecto : ['1', 'true', 'si', 'yes'].includes(v.toLowerCase());

/**
 * TLS hacia PostgreSQL (apartado 7.8.1, tránsito interno): con DB_SSL=true se verifica el certificado
 * del servidor y su nombre (verify-full) contra la CA de DB_SSL_CA_FILE o las CA de confianza del proceso.
 */
function tlsBaseDatos(env: NodeJS.ProcessEnv) {
  if (!bool(env.DB_SSL, false)) return undefined;
  return {
    rejectUnauthorized: !['0', 'false', 'no'].includes((env.DB_SSL_REJECT_UNAUTHORIZED ?? '').toLowerCase()),
    ca: env.DB_SSL_CA_FILE ? readFileSync(env.DB_SSL_CA_FILE, 'utf8') : undefined,
  };
}

export default function configuracion(): { app: Configuracion } {
  const env = process.env;
  const emisor = (env.OIDC_ISSUER ?? 'http://localhost:8080/realms/danyris').replace(/\/+$/, '');
  return {
    app: {
      puerto: parseInt(env.PORT ?? '3002', 10),
      entorno: env.NODE_ENV ?? 'development',
      baseDatos: {
        url: env.DATABASE_URL || undefined,
        host: env.DB_HOST ?? 'localhost',
        puerto: parseInt(env.DB_PORT ?? '5432', 10),
        usuario: env.DB_USERNAME ?? 'postgres',
        password: leerSecreto('DB_PASSWORD') ?? 'postgres',
        nombre: env.DB_NAME ?? 'activos_db',
        ssl: bool(env.DB_SSL, false),
        sslOpciones: tlsBaseDatos(env),
        sincronizar: bool(env.DB_SYNC, true),
        crearSiNoExiste: bool(env.DB_CREATE_IF_MISSING, true),
      },
      oidc: {
        emisor,
        jwksUri: env.OIDC_JWKS_URI ?? `${emisor}/protocol/openid-connect/certs`,
        audiencia: env.OIDC_AUDIENCE ?? 'danyris-api',
      },
      importaciones: {
        maxBytes: parseInt(env.IMPORT_MAX_MB ?? '5', 10) * 1024 * 1024,
        maxFilas: parseInt(env.IMPORT_MAX_FILAS ?? '5000', 10),
      },
      semilla: {
        demo: bool(env.SEED_DEMO, false),
      },
      cors: (env.CORS_ORIGINS ?? 'http://localhost:4000,http://localhost:3000')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    },
  };
}
