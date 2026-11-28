import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { passportJwtSecret } from 'jwks-rsa';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Repository } from 'typeorm';
import { Problemas } from '../common/problema';
import type { Configuracion } from '../config/configuracion';
import { User } from '../usuarios/user.entity';
import { aUsuarioActual, ClaimsKeycloak } from './claims';
import { UsuarioActual } from './usuario-actual';

/**
 * Valida el token de acceso emitido por Keycloak (control 8.5):
 * firma RS256 con las claves públicas del realm (JWKS, con caché y rotación), emisor, audiencia
 * "danyris-api" y vencimiento. Se rechaza cualquier otro algoritmo (incluido "none" y HS256).
 * Después confirma en la base que la cuenta exista y siga activa: una cuenta dada de baja recibe 401
 * de inmediato, aunque su token aún no haya vencido (prueba KC-04).
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(User) private readonly usuarios: Repository<User>,
  ) {
    const oidc = config.get<Configuracion>('app')!.oidc;
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKeyProvider: passportJwtSecret({
        jwksUri: oidc.jwksUri,
        cache: true,
        cacheMaxAge: 10 * 60 * 1000,
        rateLimit: true,
        jwksRequestsPerMinute: 10,
      }),
      issuer: oidc.emisor,
      audience: oidc.audiencia,
      algorithms: ['RS256'],
      passReqToCallback: true,
    });
  }

  async validate(req: Request, claims: ClaimsKeycloak): Promise<UsuarioActual> {
    const token = ExtractJwt.fromAuthHeaderAsBearerToken()(req) ?? '';
    const u = aUsuarioActual(claims, token);
    if (!u)
      throw Problemas.noAutenticado('El token no corresponde a una cuenta de la aplicación (faltan usuarioId o rol).');
    const cuenta = await this.usuarios.findOne({ where: { id: u.id }, relations: { empresa: true } });
    if (!cuenta || !cuenta.isActive) {
      throw Problemas.noAutenticado('La cuenta está deshabilitada o ya no existe. Contacte al administrador.');
    }
    // La base del servicio es la fuente vigente del rol y la empresa (un cambio surte efecto de inmediato).
    return {
      ...u,
      username: cuenta.username,
      email: cuenta.email,
      role: cuenta.role,
      empresaId: cuenta.empresaId ?? null,
      empresaRuc: cuenta.empresa?.ruc ?? u.empresaRuc,
    };
  }
}
