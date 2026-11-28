import type { Express } from 'express';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import swaggerUi from 'swagger-ui-express';
import type { ConfigGateway } from '../configuracion';

/**
 * Documentación unificada de la API: Swagger UI con los contratos OpenAPI 3.1 de ambos servicios.
 *   GET /docs                                        → Swagger UI (selector de contrato)
 *   GET /docs/contratos/tickets-service.v1.yaml      → contrato del Servicio de Tickets
 *   GET /docs/contratos/clientes-activos-service.v1.yaml → contrato del Servicio de Clientes y Activos
 *   GET /docs/contratos/semantic-service.v1.yaml     → contrato del Servicio Semántico
 * "Authorize" inicia sesión en Keycloak con el cliente público danyris-swagger (código de autorización + PKCE).
 * Las URL de Keycloak de los contratos se reemplazan por las del entorno (OIDC_ISSUER).
 */
export function montarDocumentacion(app: Express, cfg: ConfigGateway) {
  const dir = [
    process.env.CONTRATOS_DIR,
    resolve(process.cwd(), 'contracts'),
    resolve(process.cwd(), '..', 'contracts'),
  ]
    .filter((d): d is string => !!d)
    .find((d) => existsSync(resolve(d, 'tickets-service.v1.yaml')));
  if (!dir) {
    console.warn('[Documentacion] No se encontró la carpeta de contratos; /docs no estará disponible.');
    return;
  }
  const contratos = new Map<string, string>();
  for (const f of ['tickets-service.v1.yaml', 'clientes-activos-service.v1.yaml', 'semantic-service.v1.yaml']) {
    if (!existsSync(resolve(dir, f))) continue;
    const texto = readFileSync(resolve(dir, f), 'utf8').replace(
      /https:\/\/localhost:8443\/realms\/danyris/g,
      cfg.oidc.emisor,
    );
    contratos.set(f, texto);
  }
  app.get('/docs/contratos/:archivo', (req, res) => {
    const texto = contratos.get(req.params.archivo);
    if (!texto)
      return res.status(404).type('application/problem+json').send({ status: 404, title: 'Contrato no encontrado' });
    res.type('application/yaml; charset=utf-8').send(texto);
  });
  app.use(
    '/docs',
    swaggerUi.serve,
    swaggerUi.setup(undefined, {
      customSiteTitle: 'Danyris · API REST v1',
      explorer: true,
      swaggerOptions: {
        urls: [
          { url: '/docs/contratos/tickets-service.v1.yaml', name: 'Servicio de Tickets v1' },
          { url: '/docs/contratos/clientes-activos-service.v1.yaml', name: 'Servicio de Clientes y Activos v1' },
          { url: '/docs/contratos/semantic-service.v1.yaml', name: 'Servicio Semántico (RDF / SPARQL) v1' },
        ],
        persistAuthorization: true,
        displayRequestDuration: true,
        // Swagger UI redirige a /docs/oauth2-redirect.html (registrado en el cliente de Keycloak).
        oauth: {
          clientId: cfg.oidc.clienteSwagger,
          usePkceWithAuthorizationCodeGrant: true,
          scopes: ['openid'],
        },
      },
    }),
  );
}
