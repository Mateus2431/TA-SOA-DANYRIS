import './common/fechas'; // configura el parser de columnas DATE antes de abrir conexiones
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { PassportModule } from '@nestjs/passport';
import { TerminusModule } from '@nestjs/terminus';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ActivosModule } from './activos/activos.module';
import { JwtAuthGuard, RolesGuard } from './auth/guards';
import { JwtStrategy } from './auth/jwt.strategy';
import { ClientesModule } from './clientes/clientes.module';
import { FiltroProblemas } from './common/filtro-problemas.filter';
import { InterceptorRespuesta } from './common/respuesta';
import configuracion, { Configuracion } from './config/configuracion';
import { GarantiasModule } from './garantias/garantias.module';
import { ImportacionesModule } from './importaciones/importaciones.module';
import { ProveedoresModule } from './proveedores/proveedores.module';
import { SaludController } from './salud/salud.controller';
import { SemillaService } from './semilla/semilla.service';
import { ServiciosModule } from './servicios/servicios.module';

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
          synchronize: db.sincronizar,
          extra: { max: 10, connectionTimeoutMillis: 5000 },
        };
      },
    }),
    PassportModule,
    TerminusModule,
    ClientesModule,
    ProveedoresModule,
    ActivosModule,
    ServiciosModule,
    GarantiasModule,
    ImportacionesModule,
  ],
  controllers: [SaludController],
  providers: [
    JwtStrategy,
    SemillaService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: InterceptorRespuesta },
    { provide: APP_FILTER, useClass: FiltroProblemas },
  ],
})
export class AppModule {}
