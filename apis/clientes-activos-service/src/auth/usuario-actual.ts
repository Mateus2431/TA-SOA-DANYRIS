import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export type Rol = 'super-admi' | 'admin' | 'user' | 'ti';
export const ROLES: Rol[] = ['super-admi', 'admin', 'user', 'ti'];
export const ROLES_ADMIN: Rol[] = ['admin', 'super-admi'];

/** Usuario autenticado según el token de acceso de Keycloak (claims usuarioId, empresaRuc y roles). */
export interface UsuarioActual {
  id: number;
  sub?: string;
  username: string;
  email: string;
  role: Rol;
  empresaId: number | null;
  empresaRuc: string | null;
  token: string;
}

export const esAdmin = (u: Pick<UsuarioActual, 'role'>) => u.role === 'admin' || u.role === 'super-admi';

export const IS_PUBLIC_KEY = 'isPublic';
/** Marca una ruta como pública (sin JWT). */
export const Publico = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
/** Restringe una ruta a ciertos roles (403 si el rol no coincide). */
export const Roles = (...roles: Rol[]) => SetMetadata(ROLES_KEY, roles);

/** Inyecta el usuario autenticado en el controlador. */
export const Usuario = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UsuarioActual => ctx.switchToHttp().getRequest().user,
);
