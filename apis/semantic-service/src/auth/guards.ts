import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { ProblemaException } from '../common/problema';
import { IS_PUBLIC_KEY, Rol, ROLES_KEY } from './usuario-actual';

/** Exige un JWT válido en todas las rutas salvo las marcadas con @Publico() (RNF-01). */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const publico = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (publico) return true;
    return super.canActivate(context);
  }

  handleRequest<T>(err: unknown, user: T, info: unknown): T {
    if (err || !user) {
      const nombre = (info as Error | undefined)?.name;
      const detalle =
        nombre === 'TokenExpiredError'
          ? 'El token de acceso venció. Inicie sesión nuevamente.'
          : nombre === 'JsonWebTokenError'
            ? 'El token de acceso no es válido.'
            : 'Se requiere un token de acceso (cabecera Authorization: Bearer <token>).';
      throw new ProblemaException('no-autenticado', detalle);
    }
    return user;
  }
}

/** Verifica el rol declarado con @Roles(...). */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requeridos = this.reflector.getAllAndOverride<Rol[]>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!requeridos?.length) return true;
    const { user } = context.switchToHttp().getRequest();
    if (!user || !requeridos.includes(user.role)) {
      throw new ProblemaException('sin-permiso', `Esta operación requiere uno de los roles: ${requeridos.join(', ')}.`);
    }
    return true;
  }
}
