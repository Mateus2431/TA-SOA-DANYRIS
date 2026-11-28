import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createServer, Server } from 'http';
import { Client } from 'pg';
import { AppModule } from '../src/app.module';
import { asegurarBaseDatos } from '../src/common/base-datos';
import configuracion from '../src/config/configuracion';
import { configurarApp } from '../src/configurar-app';

import { DataSource } from 'typeorm';
import { User } from '../src/usuarios/user.entity';
import { KeycloakFalso } from './identidad-falsa';

/** Keycloak de prueba compartido por la suite (se inicia antes que la aplicación). */
export const keycloak = new KeycloakFalso();

/** Levanta la aplicación sobre una base de pruebas vacía (se recrea y se carga la demo). */
export async function crearApp(): Promise<INestApplication> {
  const db = configuracion().app.baseDatos;
  await asegurarBaseDatos(db);
  const pg = new Client({
    host: db.host,
    port: db.puerto,
    user: db.admin!.usuario,
    password: db.admin!.password,
    database: db.nombre,
  });
  await pg.connect();
  await pg.query(`ALTER DATABASE "${db.nombre}" OWNER TO "${db.usuario}"`);
  await pg.query(`DROP SCHEMA public CASCADE; CREATE SCHEMA public AUTHORIZATION "${db.usuario}";`);
  await pg.end();

  const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = modulo.createNestApplication();
  configurarApp(app);
  await app.init();
  return app;
}

/**
 * Token de acceso como el que emite Keycloak para la cuenta demo indicada: los claims usuarioId,
 * empresaId, empresaRuc y roles salen de la base (igual que los atributos del realm importado).
 */
export async function token(
  app: INestApplication,
  email: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const u = await app
    .get(DataSource)
    .getRepository(User)
    .findOneOrFail({ where: { email }, relations: { empresa: true } });
  return keycloak.firmar({
    sub: u.keycloakId ?? `kc-${u.id}`,
    usuarioId: u.id,
    empresaId: u.empresaId,
    empresaRuc: u.empresa?.ruc ?? null,
    roles: [u.role, 'default-roles-danyris'],
    name: u.username,
    email: u.email,
    preferred_username: u.email,
    ...extra,
  });
}

/**
 * Doble de prueba del Servicio de Clientes y Activos: responde como su contrato
 * (GET /activos/{serie} y GET /activos/{serie}/garantia) para un único equipo.
 */
export class ActivosFalso {
  private servidor?: Server;
  llamadas: { url: string; auth?: string }[] = [];

  constructor(
    private readonly serie: string,
    private readonly puerto = 39123,
  ) {}

  async iniciar() {
    this.servidor = createServer((req, res) => {
      this.llamadas.push({ url: req.url ?? '', auth: req.headers.authorization });
      const json = (status: number, cuerpo: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(cuerpo));
      };
      const base = `/api/v1/activos/${this.serie}`;
      if (req.url === base) return json(200, { data: { serie: this.serie, marca: 'HP', modelo: 'ProBook 450 G9' } });
      if (req.url === `${base}/garantia`) {
        return json(200, {
          data: {
            recurso: { tipo: 'ACTIVO', id: this.serie },
            fechaConsulta: '2026-10-16',
            enGarantia: true,
            fechaInicio: '2026-01-10',
            fechaFin: '2027-01-10',
            diasRestantes: 86,
            cobertura: 'Partes y mano de obra',
          },
        });
      }
      return json(404, { type: 'urn:danyris:problema:no-encontrado', title: 'Recurso no encontrado', status: 404 });
    });
    await new Promise<void>((ok) => this.servidor!.listen(this.puerto, '127.0.0.1', ok));
  }

  async detener() {
    if (!this.servidor) return;
    await new Promise<void>((ok) => this.servidor!.close(() => ok()));
    this.servidor = undefined;
  }
}
