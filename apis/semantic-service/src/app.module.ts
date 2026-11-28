import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { PassportModule } from '@nestjs/passport';
import { JwtAuthGuard, RolesGuard } from './auth/guards';
import { JwtStrategy } from './auth/jwt.strategy';
import { FiltroProblemas } from './common/filtro-problemas.filter';
import { InterceptorRespuesta } from './common/respuesta';
import configuracion from './config/configuracion';
import { ConsultasService } from './consultas/consultas.service';
import { SaludController } from './salud/salud.controller';
import { SemanticaController } from './semantica.controller';
import { FuentesClient } from './sincronizacion/fuentes.client';
import { SincronizacionService } from './sincronizacion/sincronizacion.service';
import { SparqlClient } from './sparql/sparql.client';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, load: [configuracion] }), PassportModule],
  controllers: [SemanticaController, SaludController],
  providers: [
    JwtStrategy,
    SparqlClient,
    FuentesClient,
    SincronizacionService,
    ConsultasService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: InterceptorRespuesta },
    { provide: APP_FILTER, useClass: FiltroProblemas },
  ],
})
export class AppModule {}
