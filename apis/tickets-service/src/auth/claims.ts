import type { Rol, UsuarioActual } from './usuario-actual';

/** Claims del token de acceso de Keycloak que usa la API (mapeadores del realm danyris). */
export interface ClaimsKeycloak {
  sub: string;
  usuarioId?: number | string;
  empresaId?: number | string | null;
  empresaRuc?: string | null;
  roles?: string[];
  realm_access?: { roles?: string[] };
  name?: string;
  preferred_username?: string;
  email?: string;
  azp?: string;
  exp?: number;
}

/** Orden de precedencia si una cuenta tuviera más de un rol de la aplicación. */
const ROLES_APP: Rol[] = ['super-admi', 'admin', 'ti', 'user'];

export function rolDe(c: ClaimsKeycloak): Rol | null {
  const roles = c.roles ?? c.realm_access?.roles ?? [];
  return ROLES_APP.find((r) => roles.includes(r)) ?? null;
}

/** Convierte los claims en el usuario autenticado de la API (sin consultar la base). */
export function aUsuarioActual(c: ClaimsKeycloak, token: string): UsuarioActual | null {
  const rol = rolDe(c);
  const id = Number(c.usuarioId);
  if (!rol || !Number.isInteger(id) || id <= 0) return null;
  const empresa = c.empresaId === null || c.empresaId === undefined || c.empresaId === '' ? null : Number(c.empresaId);
  return {
    id,
    sub: c.sub,
    username: c.name ?? c.preferred_username ?? c.email ?? '',
    email: c.email ?? '',
    role: rol,
    empresaId: empresa,
    empresaRuc: c.empresaRuc ?? null,
    token,
  };
}
