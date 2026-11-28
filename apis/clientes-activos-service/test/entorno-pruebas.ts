// Variables de entorno de las pruebas e2e (se cargan antes que la aplicación).
process.env.OIDC_ISSUER = 'http://127.0.0.1:39125/realms/danyris';
process.env.DB_NAME = process.env.DB_NAME_TEST ?? 'activos_test';
process.env.DB_HOST = process.env.DB_HOST ?? 'localhost';
process.env.DB_PORT = process.env.DB_PORT ?? '5432';
process.env.DB_USERNAME = process.env.DB_USERNAME ?? 'postgres';
process.env.DB_PASSWORD = process.env.DB_PASSWORD ?? 'postgres';
process.env.DB_SYNC = 'true';
process.env.SEED_DEMO = 'true';
