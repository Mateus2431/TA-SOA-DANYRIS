import { readFileSync } from 'fs';

/**
 * Configuración del Servicio de Tickets a partir de variables de entorno.
 * Se valida al arrancar: si falta algo obligatorio el servicio no inicia.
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
    /** Cuenta administradora opcional para crear la cuenta y la base de la aplicación. */
    admin?: { usuario: string; password: string };
    sincronizar: boolean;
    ejecutarMigraciones: boolean;
    crearSiNoExiste: boolean;
  };
  /** Validación de los tokens de acceso emitidos por Keycloak (OpenID Connect, RS256). */
  oidc: {
    emisor: string;
    jwksUri: string;
    audiencia: string;
  };
  /** Sincronización de cuentas con Keycloak (API de administración, cuenta de servicio). */
  keycloak: {
    habilitado: boolean;
    url: string;
    realm: string;
    clienteId: string;
    clienteSecreto: string;
    timeoutMs: number;
  };
  activos: {
    url: string;
    timeoutMs: number;
  };
  adjuntos: {
    directorio: string;
    maxBytes: number;
    maxArchivos: number;
  };
  /**
   * Antivirus de los adjuntos (control 8.7): clamd por TCP (protocolo INSTREAM). Sin host, el análisis
   * se omite (entorno local). Con obligatorio=true, si clamd no responde la carga se rechaza (503).
   */
  antivirus: {
    host?: string;
    puerto: number;
    obligatorio: boolean;
    timeoutMs: number;
  };
  correo: {
    habilitado: boolean;
  };
  /** Clave y certificado de firma de constancias (ECDSA P-384, emitidos por la CA del laboratorio). */
  firma: {
    claveArchivo?: string;
    certificadoArchivo?: string;
  };
  semilla: {
    demo: boolean;
    superAdminEmail?: string;
  };
  cors: string[];
}

/**
 * Lee un secreto desde VARIABLE_FILE (secreto de Docker montado como archivo) o, si no existe, desde VARIABLE.
 */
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
  const secretoAdmin = leerSecreto('KEYCLOAK_ADMIN_CLIENT_SECRET');

  return {
    app: {
      puerto: parseInt(env.PORT ?? '3001', 10),
      entorno: env.NODE_ENV ?? 'development',
      baseDatos: {
        url: env.DATABASE_URL || undefined,
        host: env.DB_HOST ?? 'localhost',
        puerto: parseInt(env.DB_PORT ?? '5432', 10),
        usuario: env.DB_USERNAME ?? 'danyris_tickets',
        password: leerSecreto('DB_PASSWORD') ?? 'danyris_tickets_local',
        nombre: env.DB_NAME ?? 'tickets_db',
        ssl: bool(env.DB_SSL, false),
        sslOpciones: tlsBaseDatos(env),
        admin: env.DB_ADMIN_USERNAME
          ? { usuario: env.DB_ADMIN_USERNAME, password: env.DB_ADMIN_PASSWORD ?? '' }
          : undefined,
        sincronizar: bool(env.DB_SYNC, false),
        ejecutarMigraciones: bool(env.DB_MIGRATIONS_RUN, !bool(env.DB_SYNC, false)),
        crearSiNoExiste: bool(env.DB_CREATE_IF_MISSING, true),
      },
      oidc: {
        emisor,
        // Dentro de Docker las claves se leen por la red interna; el emisor sigue siendo la URL pública.
        jwksUri: env.OIDC_JWKS_URI ?? `${emisor}/protocol/openid-connect/certs`,
        audiencia: env.OIDC_AUDIENCE ?? 'danyris-api',
      },
      keycloak: {
        habilitado: bool(env.KEYCLOAK_SYNC, true),
        url: (env.KEYCLOAK_URL ?? emisor.replace(/\/realms\/.*$/, '')).replace(/\/+$/, ''),
        realm: env.KEYCLOAK_REALM ?? 'danyris',
        clienteId: env.KEYCLOAK_ADMIN_CLIENT_ID ?? 'danyris-tickets-admin',
        clienteSecreto: secretoAdmin ?? '',
        timeoutMs: parseInt(env.KEYCLOAK_TIMEOUT_MS ?? '5000', 10),
      },
      activos: {
        url: (env.ACTIVOS_URL ?? 'http://localhost:3002/api/v1').replace(/\/+$/, ''),
        timeoutMs: parseInt(env.ACTIVOS_TIMEOUT_MS ?? '2000', 10),
      },
      adjuntos: {
        directorio: env.UPLOADS_DIR ?? './uploads',
        maxBytes: parseInt(env.UPLOAD_MAX_MB ?? '5', 10) * 1024 * 1024,
        maxArchivos: 3,
      },
      antivirus: {
        host: env.CLAMAV_HOST || undefined,
        puerto: parseInt(env.CLAMAV_PORT ?? '3310', 10),
        obligatorio: bool(env.ANTIVIRUS_OBLIGATORIO, false),
        timeoutMs: parseInt(env.CLAMAV_TIMEOUT_MS ?? '15000', 10),
      },
      correo: {
        habilitado: bool(env.MAIL_ENABLED, false),
      },
      firma: {
        claveArchivo: env.FIRMA_CLAVE_FILE || undefined,
        certificadoArchivo: env.FIRMA_CERTIFICADO_FILE || undefined,
      },
      semilla: {
        demo: bool(env.SEED_DEMO, false),
        superAdminEmail: env.SUPERADMIN_EMAIL,
      },
      cors: (env.CORS_ORIGINS ?? 'http://localhost:4000,http://localhost:3000')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    },
  };
}
