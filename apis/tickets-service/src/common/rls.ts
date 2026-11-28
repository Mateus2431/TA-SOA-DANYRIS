import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';
import { DataSource } from 'typeorm';
import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner';
import { Observable } from 'rxjs';
import type { UsuarioActual } from '../auth/usuario-actual';

/**
 * Seguridad a nivel de fila (Row Level Security) de PostgreSQL — segunda barrera del aislamiento
 * multiempresa (RS-02, control 8.3). La primera barrera es el filtro por empresaId de cada consulta
 * de la API; si alguna consulta lo omitiera, PostgreSQL igual devolvería solo las filas de la
 * empresa del usuario autenticado.
 *
 * Cómo funciona:
 *  1. InterceptorRls guarda la empresa del token en un AsyncLocalStorage durante la solicitud.
 *  2. Antes de cada consulta, la conexión fija app.empresa_id con set_config (solo si cambió).
 *  3. Las políticas de las tablas ticket y ticket_history comparan empresaId con ese valor.
 * Sin contexto (consulta fuera de una solicitud) no se ve ninguna fila. Las tareas internas
 * (carga de la demo) se ejecutan explícitamente con enContextoSistema().
 *
 * Requisito: la cuenta de la API no debe ser superusuario ni tener BYPASSRLS (ver bases-de-datos/).
 */
interface ContextoRls {
  empresaId?: number | null;
  sistema?: boolean;
}

const almacen = new AsyncLocalStorage<ContextoRls>();

export const enContextoSistema = <T>(fn: () => Promise<T>) => almacen.run({ sistema: true }, fn);
export const enContextoEmpresa = <T>(empresaId: number | null, fn: () => Promise<T>) => almacen.run({ empresaId }, fn);

const valores = () => {
  const c = almacen.getStore();
  return {
    empresa: c?.empresaId ? String(c.empresaId) : '',
    contexto: c?.sistema ? 'sistema' : '',
  };
};

let instalado = false;
/** Hace que cada consulta de TypeORM lleve el contexto de empresa de la solicitud en curso. */
export function instalarContextoRls() {
  if (instalado) return;
  instalado = true;
  const proto = PostgresQueryRunner.prototype as any;
  const consultar = proto.query;
  const revertir = proto.rollbackTransaction;
  proto.query = async function (this: any, sql: string, params?: unknown[], estructurado?: boolean) {
    if (!this.isReleased) {
      const conexion = await this.connect();
      const v = valores();
      const clave = `${v.empresa}|${v.contexto}`;
      if (conexion.__contextoRls !== clave) {
        await conexion.query("SELECT set_config('app.empresa_id', $1, false), set_config('app.contexto', $2, false)", [
          v.empresa,
          v.contexto,
        ]);
        conexion.__contextoRls = clave;
      }
    }
    return consultar.call(this, sql, params, estructurado);
  };
  // Un ROLLBACK deshace también set_config: se olvida el contexto para volver a fijarlo.
  proto.rollbackTransaction = async function (this: any) {
    if (this.databaseConnection) this.databaseConnection.__contextoRls = undefined;
    return revertir.call(this);
  };
}

@Injectable()
export class InterceptorRls implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const usuario = ctx.switchToHttp().getRequest().user as UsuarioActual | undefined;
    return new Observable((sub) =>
      almacen.run({ empresaId: usuario?.empresaId ?? null }, () => next.handle().subscribe(sub)),
    );
  }
}

const POLITICA_EMPRESA = `current_setting('app.contexto', true) = 'sistema'
  OR "empresaId" = NULLIF(current_setting('app.empresa_id', true), '')::int`;
const POLITICA_HISTORIAL = `current_setting('app.contexto', true) = 'sistema'
  OR EXISTS (SELECT 1 FROM "ticket" t WHERE t."id" = "ticketId")`;

/**
 * Historial de auditoría inmutable (control 8.15, prueba de la Tabla 43): ninguna cuenta —tampoco el
 * administrador de la base— puede modificar ni borrar filas de ticket_history. El intento se rechaza y
 * PostgreSQL lo deja en su registro con el prefijo DANYRIS-AUDITORIA, que Wazuh convierte en alerta.
 * Excepciones registradas: la seudonimización del responsable cuando se elimina su cuenta
 * (ON DELETE SET NULL de actualizadoPorId) y el vaciado del reinicio de la demostración.
 */
export const SQL_HISTORIAL_INMUTABLE = `
CREATE OR REPLACE FUNCTION danyris_historial_inmutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    IF current_setting('danyris.reinicio_demo', true) = 'on' THEN
      RAISE WARNING 'DANYRIS-AUDITORIA: % vaciada por el reinicio de la demostracion (cuenta %)', TG_TABLE_NAME, current_user;
      RETURN NULL;
    END IF;
    RAISE EXCEPTION 'DANYRIS-AUDITORIA: el historial de auditoria es inmutable (TRUNCATE denegado a %)', current_user;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW."actualizadoPorId" IS NULL
     AND (to_jsonb(NEW) - 'actualizadoPorId') = (to_jsonb(OLD) - 'actualizadoPorId') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'DANYRIS-AUDITORIA: el historial de auditoria es inmutable (% denegado a %)', TG_OP, current_user;
END $$;
DO $$
BEGIN
  -- Se crean solo si faltan: borrar o desactivar estos disparadores es lo que Wazuh vigila (regla 100133).
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'historial_inmutable' AND tgrelid = '"ticket_history"'::regclass) THEN
    CREATE TRIGGER historial_inmutable BEFORE UPDATE OR DELETE ON "ticket_history"
      FOR EACH ROW EXECUTE FUNCTION danyris_historial_inmutable();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'historial_inmutable_vaciado' AND tgrelid = '"ticket_history"'::regclass) THEN
    CREATE TRIGGER historial_inmutable_vaciado BEFORE TRUNCATE ON "ticket_history"
      FOR EACH STATEMENT EXECUTE FUNCTION danyris_historial_inmutable();
  END IF;
END $$;`;

/** Activa RLS y crea las políticas (idempotente). También informa si la cuenta las puede evadir. */
@Injectable()
export class PoliticasRls implements OnApplicationBootstrap {
  private readonly logger = new Logger('RLS');
  estado: { activo: boolean; usuario: string; motivo?: string } = { activo: false, usuario: '' };

  constructor(private readonly ds: DataSource) {}

  async onApplicationBootstrap() {
    await enContextoSistema(async () => {
      const sql = (tabla: string, politica: string) => `
        ALTER TABLE "${tabla}" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "${tabla}" FORCE ROW LEVEL SECURITY;
        DROP POLICY IF EXISTS aislamiento_empresa ON "${tabla}";
        CREATE POLICY aislamiento_empresa ON "${tabla}" USING (${politica}) WITH CHECK (${politica});`;
      try {
        await this.ds.query(
          sql('ticket', POLITICA_EMPRESA) +
            sql('ticket_history', POLITICA_HISTORIAL) +
            sql('adjunto_huella', POLITICA_HISTORIAL),
        );
      } catch (e) {
        this.logger.error(`No se pudieron crear las políticas RLS: ${(e as Error).message}`);
      }
      try {
        await this.ds.query(SQL_HISTORIAL_INMUTABLE);
      } catch (e) {
        this.logger.error(`No se pudo proteger el historial de auditoría: ${(e as Error).message}`);
      }
      const [r] = await this.ds.query(
        'SELECT current_user AS usuario, rolsuper AS superusuario, rolbypassrls AS evade FROM pg_roles WHERE rolname = current_user',
      );
      const evade = r.superusuario || r.evade;
      this.estado = {
        activo: !evade,
        usuario: r.usuario,
        ...(evade ? { motivo: `la cuenta "${r.usuario}" es superusuario o tiene BYPASSRLS` } : {}),
      };
      if (evade) {
        this.logger.warn(`RLS creada pero sin efecto: ${this.estado.motivo}. Use la cuenta danyris_tickets.`);
      } else {
        this.logger.log(`RLS activa en ticket, ticket_history y adjunto_huella (cuenta "${r.usuario}").`);
      }
    });
  }
}
