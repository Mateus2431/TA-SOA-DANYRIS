import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import { passportJwtSecret } from 'jwks-rsa';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ProblemaException } from '../common/problema';
import type { Configuracion } from '../config/configuracion';
import { aUsuarioActual, ClaimsKeycloak } from './claims';
import { UsuarioActual } from './usuario-actual';

/**
 * Valida el token de acceso emitido por Keycloak: firma RS256 con las claves públicas del realm (JWKS),
 * emisor, audiencia "danyris-api" y vencimiento. El alcance por cliente sale del claim empresaRuc.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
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

  validate(req: Request, claims: ClaimsKeycloak): UsuarioActual {
    const u = aUsuarioActual(claims, ExtractJwt.fromAuthHeaderAsBearerToken()(req) ?? '');
    if (!u)
      throw new ProblemaException(
        'no-autenticado',
        'El token no corresponde a una cuenta de la aplicación (faltan usuarioId o rol).',
      );
    return u;
  }
}
