import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ROLES, type Rol } from '../auth/usuario-actual';
import { PaginacionDto } from '../common/paginacion.dto';
import { ABooleano, Recortar } from '../common/validacion';

export class UsuarioCrearDto {
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(60)
  username: string;

  @Recortar()
  @IsEmail()
  @MaxLength(120)
  email: string;

  /**
   * Contraseña TEMPORAL (política de Keycloak: 12 a 64 caracteres y no estar en la lista de prohibidas).
   * El usuario debe cambiarla y configurar su TOTP en el primer ingreso.
   */
  @IsString()
  @MinLength(12)
  @MaxLength(64)
  password: string;

  @IsIn(['admin', 'user', 'ti'])
  role: Exclude<Rol, 'super-admi'>;
}

export class UsuarioActualizarDto {
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(60)
  username?: string;

  @IsOptional()
  @Recortar()
  @IsEmail()
  @MaxLength(120)
  email?: string;

  /** Restablece la contraseña como temporal en Keycloak (se exige cambiarla en el siguiente ingreso). */
  @IsOptional()
  @IsString()
  @MinLength(12)
  @MaxLength(64)
  password?: string;

  @IsOptional()
  @IsIn(ROLES)
  role?: Rol;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class FiltroUsuariosDto extends PaginacionDto {
  @IsOptional()
  @IsIn(ROLES)
  role?: Rol;

  @IsOptional()
  @ABooleano()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
