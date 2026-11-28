import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { TypeOrmModule } from '@nestjs/typeorm';
import { memoryStorage } from 'multer';
import { extname } from 'path';
import { ActivosModule } from '../activos/activos.module';
import { Activo } from '../activos/activo.entity';
import { Cliente } from '../clientes/cliente.entity';
import { ClientesModule } from '../clientes/clientes.module';
import type { Configuracion } from '../config/configuracion';
import { ProblemaException } from '../common/problema';
import { Garantia } from '../garantias/garantia.entity';
import { GarantiasModule } from '../garantias/garantias.module';
import { Proveedor } from '../proveedores/proveedor.entity';
import { ProveedoresModule } from '../proveedores/proveedores.module';
import { Servicio } from '../servicios/servicio.entity';
import { ServiciosModule } from '../servicios/servicios.module';
import { Importacion } from './importacion.entity';
import { ImportacionesController } from './importaciones.controller';
import { ImportacionesService } from './importaciones.service';
import { PerfiladoService } from './perfilado.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Importacion, Cliente, Proveedor, Activo, Servicio, Garantia]),
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        storage: memoryStorage(),
        limits: { fileSize: config.get<Configuracion>('app')!.importaciones.maxBytes, files: 1 },
        fileFilter: (_req: unknown, file: Express.Multer.File, cb: (e: Error | null, ok: boolean) => void) => {
          const ext = extname(file.originalname).toLowerCase();
          if (ext !== '.csv' && ext !== '.xlsx') {
            return cb(new ProblemaException('tipo-no-soportado', 'Solo se aceptan archivos .csv o .xlsx.'), false);
          }
          cb(null, true);
        },
      }),
    }),
    ClientesModule,
    ProveedoresModule,
    ActivosModule,
    ServiciosModule,
    GarantiasModule,
  ],
  controllers: [ImportacionesController],
  providers: [ImportacionesService, PerfiladoService],
})
export class ImportacionesModule {}
