import { Logger } from '@nestjs/common';
import { Client } from 'pg';
import type { Configuracion } from '../config/configuracion';

/**
 * Crea la base de datos si no existe (útil en un equipo de desarrollo con PostgreSQL local).
 * Con Docker Compose la base ya la crea el contenedor de PostgreSQL.
 */
export async function asegurarBaseDatos(cfg: Configuracion['baseDatos']) {
  if (!cfg.crearSiNoExiste || cfg.url) return;
  const logger = new Logger('BaseDatos');
  const cliente = new Client({
    host: cfg.host,
    port: cfg.puerto,
    user: cfg.usuario,
    password: cfg.password,
    database: 'postgres',
    ssl: cfg.sslOpciones,
  });
  try {
    await cliente.connect();
    const r = await cliente.query('SELECT 1 FROM pg_database WHERE datname = $1', [cfg.nombre]);
    if (r.rowCount === 0) {
      await cliente.query(`CREATE DATABASE "${cfg.nombre.replace(/"/g, '')}"`);
      logger.log(`Base de datos "${cfg.nombre}" creada.`);
    }
  } catch (e) {
    logger.warn(`No se pudo verificar/crear la base "${cfg.nombre}": ${(e as Error).message}`);
  } finally {
    await cliente.end().catch(() => undefined);
  }
}
