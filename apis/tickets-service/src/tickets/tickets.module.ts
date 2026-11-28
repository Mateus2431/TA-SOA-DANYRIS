import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { Configuracion } from '../config/configuracion';
import { CorreoService } from '../correo/correo.service';
import { ActivosClient } from '../integracion/activos.client';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { User } from '../usuarios/user.entity';
import { FirmaService } from '../criptografia/firma.service';
import { AdjuntoHuella } from './adjunto-huella.entity';
import { opcionesAdjuntos } from './adjuntos';
import { AntivirusService } from './antivirus';
import { TicketHistory } from './ticket-history.entity';
import { Ticket } from './ticket.entity';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Ticket, TicketHistory, User, AdjuntoHuella]),
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const a = config.get<Configuracion>('app')!.adjuntos;
        return opcionesAdjuntos(a.directorio, a.maxBytes);
      },
    }),
    NotificacionesModule,
  ],
  controllers: [TicketsController],
  providers: [TicketsService, ActivosClient, CorreoService, FirmaService, AntivirusService],
})
export class TicketsModule {}
