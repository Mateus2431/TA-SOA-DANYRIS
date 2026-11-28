import { Controller, Get } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { aEmpresa, aUsuario } from '../common/presentacion';
import { User } from '../usuarios/user.entity';
import { Usuario, type UsuarioActual } from './usuario-actual';

/**
 * El inicio de sesión ya no es un endpoint de esta API: lo hace Keycloak con el flujo de código de
 * autorización + PKCE (OpenID Connect). Aquí solo se expone la sesión vigente del token presentado.
 */
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(@InjectRepository(User) private readonly usuarios: Repository<User>) {}

  /** Perfil del usuario autenticado, su empresa y los datos del token (emisor, vencimiento). */
  @Get('sesion')
  async sesion(@Usuario() u: UsuarioActual) {
    const cuenta = await this.usuarios.findOneOrFail({ where: { id: u.id }, relations: { empresa: true } });
    const claims = JSON.parse(Buffer.from(u.token.split('.')[1] ?? '', 'base64url').toString() || '{}');
    return {
      usuario: aUsuario(cuenta),
      empresa: cuenta.empresa ? aEmpresa(cuenta.empresa) : null,
      token: {
        emisor: claims.iss ?? null,
        cliente: claims.azp ?? null,
        expira: claims.exp ? new Date(claims.exp * 1000).toISOString() : null,
        cuentaKeycloak: claims.sub ?? null,
      },
    };
  }
}
