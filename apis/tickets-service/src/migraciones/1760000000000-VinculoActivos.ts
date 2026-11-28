import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migración para la base de datos EXISTENTE del sistema de tickets (producción):
 * agrega el vínculo del ticket con el equipo o servicio afectado (RF-12, NI-02).
 * Es idempotente: no falla si las columnas ya existen o si la tabla aún no existe.
 * En el entorno de demostración las tablas se crean con DB_SYNC=true.
 */
export class VinculoActivos1760000000000 implements MigrationInterface {
  name = 'VinculoActivos1760000000000';

  async up(q: QueryRunner): Promise<void> {
    if (!(await q.hasTable('ticket'))) return;
    await q.query(`ALTER TABLE "ticket" ADD COLUMN IF NOT EXISTS "activoSerie" varchar(40)`);
    await q.query(`ALTER TABLE "ticket" ADD COLUMN IF NOT EXISTS "servicioCodigo" varchar(20)`);
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_ticket_activoSerie" ON "ticket" ("activoSerie")`);
  }

  async down(q: QueryRunner): Promise<void> {
    if (!(await q.hasTable('ticket'))) return;
    await q.query(`DROP INDEX IF EXISTS "IDX_ticket_activoSerie"`);
    await q.query(`ALTER TABLE "ticket" DROP COLUMN IF EXISTS "servicioCodigo"`);
    await q.query(`ALTER TABLE "ticket" DROP COLUMN IF EXISTS "activoSerie"`);
  }
}
