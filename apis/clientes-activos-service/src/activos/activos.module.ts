import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Cliente } from '../clientes/cliente.entity';
import { GarantiasModule } from '../garantias/garantias.module';
import { Proveedor } from '../proveedores/proveedor.entity';
import { Activo } from './activo.entity';
import { ActivosController } from './activos.controller';
import { ActivosService } from './activos.service';

@Module({
  imports: [TypeOrmModule.forFeature([Activo, Cliente, Proveedor]), GarantiasModule],
  controllers: [ActivosController],
  providers: [ActivosService],
  exports: [ActivosService],
})
export class ActivosModule {}
