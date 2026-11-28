import { Logger } from '@nestjs/common';
import { Client } from 'pg';
import type { Configuracion } from '../config/configuracion';

const ident = (s: string) => `"${s.replace(/"/g, '')}"`;

/**
 * Prepara la base del servicio en un PostgreSQL local (con Docker la prepara el script de
 * bases-de-datos/ al crear el contenedor):
 *  - crea la cuenta de la aplicación (sin superusuario ni BYPASSRLS, para que RLS tenga efecto);
 *  - crea la base de datos con esa cuenta como dueña.
 * Necesita una cuenta administradora (DB_ADMIN_USERNAME / DB_ADMIN_PASSWORD); si no se indica,
 * intenta crear solo la base con la cuenta de la aplicación.
 */
export async function asegurarBaseDatos(cfg: Configuracion['baseDatos']) {
  if (!cfg.crearSiNoExiste || cfg.url) return;
  const logger = new Logger('BaseDatos');
  const admin = cfg.admin ?? { usuario: cfg.usuario, password: cfg.password };
  const cliente = new Client({
    host: cfg.host,
    port: cfg.puerto,
    user: admin.usuario,
    password: admin.password,
    database: 'postgres',
    ssl: cfg.sslOpciones,
  });
  try {
    await cliente.connect();
    if (cfg.admin && cfg.admin.usuario !== cfg.usuario) {
      const rol = await cliente.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [cfg.usuario]);
      const clave = cfg.password.replace(/'/g, "''");
      if (rol.rowCount === 0) {
        await cliente.query(
          `CREATE ROLE ${ident(cfg.usuario)} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE PASSWORD '${clave}'`,
        );
        logger.log(`Cuenta de aplicación "${cfg.usuario}" creada.`);
      }
    }
    const r = await cliente.query('SELECT 1 FROM pg_database WHERE datname = $1', [cfg.nombre]);
    if (r.rowCount === 0) {
      const dueno = cfg.admin ? ` OWNER ${ident(cfg.usuario)}` : '';
      await cliente.query(`CREATE DATABASE ${ident(cfg.nombre)}${dueno} ENCODING 'UTF8'`);
      logger.log(`Base de datos "${cfg.nombre}" creada.`);
    }
  } catch (e) {
    logger.warn(`No se pudo verificar/crear la base "${cfg.nombre}": ${(e as Error).message}`);
  } finally {
    await cliente.end().catch(() => undefined);
  }
}
