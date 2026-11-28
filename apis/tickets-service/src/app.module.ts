import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { TerminusModule } from '@nestjs/terminus';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard, RolesGuard } from './auth/guards';
import { FiltroProblemas } from './common/filtro-problemas.filter';
import { InterceptorRespuesta } from './common/respuesta';
import { instalarContextoRls, InterceptorRls, PoliticasRls } from './common/rls';
import configuracion, { Configuracion } from './config/configuracion';
import { EmpresasModule } from './empresas/empresas.module';
import { IdentidadModule } from './identidad/identidad.module';
import { VinculoActivos1760000000000 } from './migraciones/1760000000000-VinculoActivos';
import { NotificacionesModule } from './notificaciones/notificaciones.module';
import { SaludController } from './salud/salud.controller';
import { SemillaService } from './semilla/semilla.service';
import { TicketsModule } from './tickets/tickets.module';
import { UsuariosModule } from './usuarios/usuarios.module';

// Cada consulta lleva la empresa de la solicitud en curso (Row Level Security).
instalarContextoRls();

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuracion] }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const db = config.get<Configuracion>('app')!.baseDatos;
        return {
          type: 'postgres' as const,
          ...(db.url
            ? { url: db.url }
            : { host: db.host, port: db.puerto, username: db.usuario, password: db.password, database: db.nombre }),
          ssl: db.sslOpciones ?? false,
          autoLoadEntities: true,
          synchronize: db.sincronizar, // solo en desarrollo/demostración
          migrations: [VinculoActivos1760000000000],
          migrationsRun: db.ejecutarMigraciones,
          migrationsTableName: 'typeorm_migrations',
          extra: { max: 10, connectionTimeoutMillis: 5000 },
        };
      },
    }),
    TerminusModule,
    IdentidadModule,
    AuthModule,
    EmpresasModule,
    UsuariosModule,
    TicketsModule,
    NotificacionesModule,
  ],
  controllers: [SaludController],
  providers: [
    SemillaService,
    PoliticasRls,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: InterceptorRls },
    { provide: APP_INTERCEPTOR, useClass: InterceptorRespuesta },
    { provide: APP_FILTER, useClass: FiltroProblemas },
  ],
})
export class AppModule {}
