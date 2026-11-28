import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { FiltroGateway } from './common/filtro';
import { SaludController } from './salud/salud.controller';

@Module({
  controllers: [SaludController],
  providers: [{ provide: APP_FILTER, useClass: FiltroGateway }],
})
export class AppModule {}
