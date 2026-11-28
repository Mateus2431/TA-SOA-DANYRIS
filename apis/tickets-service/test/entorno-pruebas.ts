// Variables de entorno de las pruebas e2e (se cargan antes que la aplicación).
// Keycloak de prueba (ver identidad-falsa.ts): emisor, claves públicas y API de administración.
process.env.OIDC_ISSUER = 'http://127.0.0.1:39124/realms/danyris';
process.env.KEYCLOAK_URL = 'http://127.0.0.1:39124';
process.env.KEYCLOAK_ADMIN_CLIENT_SECRET = 'secreto-de-pruebas'; // gitleaks:allow (valor del Keycloak falso de las pruebas)
process.env.KEYCLOAK_TIMEOUT_MS = '800';
process.env.DB_NAME = process.env.DB_NAME_TEST ?? 'tickets_test';
process.env.DB_HOST = process.env.DB_HOST ?? 'localhost';
process.env.DB_PORT = process.env.DB_PORT ?? '5432';
// Cuenta de la aplicación sin privilegios (RLS) y cuenta administradora para preparar la base.
process.env.DB_USERNAME = process.env.DB_USERNAME_TEST ?? 'danyris_tickets';
process.env.DB_PASSWORD = process.env.DB_PASSWORD_TEST ?? 'danyris_tickets_local';
process.env.DB_ADMIN_USERNAME = process.env.DB_ADMIN_USERNAME ?? 'postgres';
process.env.DB_ADMIN_PASSWORD = process.env.DB_ADMIN_PASSWORD ?? 'postgres';
process.env.DB_SYNC = 'true';
process.env.DB_MIGRATIONS_RUN = 'false';
process.env.SEED_DEMO = 'true';
process.env.MAIL_ENABLED = 'false';
process.env.ACTIVOS_URL = 'http://127.0.0.1:39123/api/v1';
process.env.ACTIVOS_TIMEOUT_MS = '800';
process.env.UPLOADS_DIR = './uploads-pruebas';
// clamd de prueba (antivirus-falso.ts): el análisis es obligatorio, como en Docker Compose.
process.env.CLAMAV_HOST = '127.0.0.1';
process.env.CLAMAV_PORT = '39125';
process.env.CLAMAV_TIMEOUT_MS = '2000';
process.env.ANTIVIRUS_OBLIGATORIO = 'true';
process.env.LOG_SEGURIDAD_ARCHIVO = require('path').resolve(__dirname, '../uploads-pruebas/registros/seguridad.log');
// Clave y certificado de firma SOLO para pruebas (tests/fixtures/pki-pruebas, emitidos por una CA descartada).
process.env.FIRMA_CLAVE_FILE = require('path').resolve(__dirname, '../../tests/fixtures/pki-pruebas/firma-pruebas.key');
process.env.FIRMA_CERTIFICADO_FILE = require('path').resolve(
  __dirname,
  '../../tests/fixtures/pki-pruebas/firma-pruebas.crt',
);
