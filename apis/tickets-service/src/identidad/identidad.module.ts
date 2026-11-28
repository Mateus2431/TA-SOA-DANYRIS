import { Global, Module } from '@nestjs/common';
import { KeycloakService } from './keycloak.service';

/** Integración con el proveedor de identidad (Keycloak), disponible para usuarios y empresas. */
@Global()
@Module({ providers: [KeycloakService], exports: [KeycloakService] })
export class IdentidadModule {}
