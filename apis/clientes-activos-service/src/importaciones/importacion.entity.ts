import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

export const TIPOS_IMPORTACION = ['clientes', 'proveedores', 'activos', 'servicios', 'garantias'] as const;
export type TipoImportacion = (typeof TIPOS_IMPORTACION)[number];
export type EstadoImportacion = 'PENDIENTE' | 'PROCESANDO' | 'COMPLETADA' | 'FALLIDA';

export interface ErrorImportacion {
  fila: number;
  campo: string | null;
  mensaje: string;
}

/** Registro de una carga por lotes (RF-10): estado, totales y filas rechazadas. */
@Entity('importacion')
export class Importacion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 20 })
  tipo: TipoImportacion;

  @Column({ type: 'varchar', length: 200 })
  archivoNombre: string;

  @Column({ type: 'varchar', length: 20, default: 'PENDIENTE' })
  estado: EstadoImportacion;

  @Column({ type: 'int', default: 0 })
  totalFilas: number;

  @Column({ type: 'int', default: 0 })
  insertadas: number;

  @Column({ type: 'int', default: 0 })
  actualizadas: number;

  @Column({ type: 'int', default: 0 })
  rechazadas: number;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  errores: ErrorImportacion[];

  @Column({ type: 'varchar', length: 120, nullable: true })
  creadoPor: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt: Date | null;
}
