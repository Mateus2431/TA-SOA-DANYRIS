import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Activo } from '../activos/activo.entity';
import { Servicio } from '../servicios/servicio.entity';
import { Garantia } from './garantia.entity';
import { GarantiasController } from './garantias.controller';
import { GarantiasService } from './garantias.service';

@Module({
  imports: [TypeOrmModule.forFeature([Garantia, Activo, Servicio])],
  controllers: [GarantiasController],
  providers: [GarantiasService],
  exports: [GarantiasService],
})
export class GarantiasModule {}
