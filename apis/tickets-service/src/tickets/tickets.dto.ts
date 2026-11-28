import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginacionDto } from '../common/paginacion.dto';
import { AMayusculas, Recortar, VacioANull } from '../common/validacion';
import { Categoria, ESTADOS, PRIORIDADES, TIPOS, type Estado, type Prioridad, type Tipo } from './ticket.entity';

export class TicketCrearDto {
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  title: string;

  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(5000)
  description: string;

  @IsOptional()
  @IsIn(TIPOS)
  tipo?: Tipo;

  @IsOptional()
  @IsIn(PRIORIDADES)
  prioridad?: Prioridad;

  @IsOptional()
  @AMayusculas()
  @IsEnum(Categoria)
  categoria?: Categoria;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usuarioSolicitanteId?: number;

  @IsOptional()
  @AMayusculas()
  @IsString()
  @MinLength(3)
  @MaxLength(40)
  activoSerie?: string;

  @IsOptional()
  @AMayusculas()
  @IsString()
  @MinLength(3)
  @MaxLength(20)
  servicioCodigo?: string;
}

export class TicketActualizarDto {
  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  title?: string;

  @IsOptional()
  @Recortar()
  @IsString()
  @MinLength(3)
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsIn(PRIORIDADES)
  prioridad?: Prioridad;

  @IsOptional()
  @AMayusculas()
  @IsEnum(Categoria)
  categoria?: Categoria;

  @IsOptional()
  @IsIn(TIPOS)
  tipo?: Tipo;

  @IsOptional()
  @VacioANull()
  @AMayusculas()
  @IsString()
  @MaxLength(40)
  activoSerie?: string | null;

  @IsOptional()
  @VacioANull()
  @AMayusculas()
  @IsString()
  @MaxLength(20)
  servicioCodigo?: string | null;
}

export class CambioEstadoDto {
  @IsIn(ESTADOS)
  status: Estado;

  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(2000)
  mensaje?: string;
}

export class AsignacionDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  assignedToId: number;
}

export class ConformidadDto {
  @IsBoolean()
  conforme: boolean;

  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(2000)
  mensaje?: string;
}

export class SlaDto {
  @ValidateIf((o) => o.totalMinutos === undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  dias?: number;

  @ValidateIf((o) => o.dias === undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(525600)
  totalMinutos?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(1)
  greenPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(1)
  yellowPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(1)
  redPct?: number;
}

export class ComentarioDto {
  @IsOptional()
  @Recortar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  mensaje?: string;
}

export const ORDENES = ['createdAt', '-createdAt', 'updatedAt', '-updatedAt', 'prioridad', '-prioridad'] as const;

export class FiltroTicketsDto extends PaginacionDto {
  @IsOptional()
  @IsIn(ESTADOS)
  status?: Estado;

  @IsOptional()
  @IsIn(PRIORIDADES)
  prioridad?: Prioridad;

  @IsOptional()
  @AMayusculas()
  @IsEnum(Categoria)
  categoria?: Categoria;

  @IsOptional()
  @IsIn(TIPOS)
  tipo?: Tipo;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  assignedToId?: number;

  @IsOptional()
  @AMayusculas()
  @IsString()
  @MaxLength(40)
  activoSerie?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  desde?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  hasta?: string;

  @IsOptional()
  @Recortar()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsIn(ORDENES)
  orden: (typeof ORDENES)[number] = '-createdAt';
}
