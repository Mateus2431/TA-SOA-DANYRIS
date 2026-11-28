/**
 * Reinicia los datos de demostración: borra todo y vuelve a cargar la semilla.
 * Uso: npm run build && npm run seed:reset
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { SemillaService } from './semilla.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  await app.get(SemillaService).reiniciarDemo();
  await app.close();
}

void main();
