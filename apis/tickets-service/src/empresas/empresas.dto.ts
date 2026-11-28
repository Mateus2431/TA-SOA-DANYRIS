import { Type } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PaginacionDto } from '../common/paginacion.dto';
import { Recortar } from '../common/validacion';

class AdminEmpresaDto {
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(60)
  username: string;

  @Recortar()
  @IsEmail()
  email: string;

  /** Contraseña temporal del administrador en Keycloak (12 a 64 caracteres). */
  @IsString()
  @MinLength(12)
  @MaxLength(64)
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  smtpPassword?: string;
}

export class EmpresaCrearDto {
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  razonSocial: string;

  @Recortar()
  @Matches(/^\d{11}$/, { message: 'debe tener 11 dígitos' })
  ruc: string;

  @Recortar()
  @IsString()
  @Length(7, 15)
  telefono: string;

  @Recortar()
  @IsEmail()
  correoContacto: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  logo?: string;

  @ValidateNested()
  @Type(() => AdminEmpresaDto)
  @IsNotEmpty()
  admin: AdminEmpresaDto;
}

export class EmpresaActualizarDto {
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  razonSocial?: string;

  @IsOptional()
  @Recortar()
  @IsString()
  @Length(7, 15)
  telefono?: string;

  @IsOptional()
  @Recortar()
  @IsEmail()
  correoContacto?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  logo?: string | null;
}

export class FiltroEmpresasDto extends PaginacionDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
