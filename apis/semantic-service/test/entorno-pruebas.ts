// Variables de entorno de las pruebas e2e (se cargan antes que la aplicación).
process.env.OIDC_ISSUER = 'http://127.0.0.1:39125/realms/danyris';
process.env.SPARQL_URL = 'http://127.0.0.1:39130/danyris';
process.env.TICKETS_URL = 'http://127.0.0.1:39131/api/v1';
process.env.ACTIVOS_URL = 'http://127.0.0.1:39131/api/v1';
process.env.SPARQL_TIMEOUT_MS = '800';
process.env.SPARQL_REINTENTOS = '1';
process.env.SPARQL_UMBRAL_FALLAS = '3';
process.env.SPARQL_ENFRIAMIENTO_MS = '400';
