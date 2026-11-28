import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Activo } from '../activos/activo.entity';
import { Servicio } from '../servicios/servicio.entity';

export const ORIGENES_GARANTIA = ['VENTA', 'PROVEEDOR', 'CONTRATO'] as const;
export type OrigenGarantia = (typeof ORIGENES_GARANTIA)[number];

/**
 * Garantía de un equipo o de un servicio (exactamente uno de los dos).
 * Hoy la garantía figura como texto libre en las hojas de Ventas; aquí es una entidad con fechas.
 */
@Entity('garantia')
@Check('CHK_garantia_un_recurso', `("activoSerie" IS NULL) <> ("servicioCodigo" IS NULL)`)
@Check('CHK_garantia_fechas', `"fechaFin" > "fechaInicio"`)
export class Garantia {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'varchar', length: 40, nullable: true })
  activoSerie: string | null;

  @ManyToOne(() => Activo, (a) => a.garantias, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'activoSerie' })
  activo: Activo | null;

  @Index()
  @Column({ type: 'varchar', length: 20, nullable: true })
  servicioCodigo: string | null;

  @ManyToOne(() => Servicio, (s) => s.garantias, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'servicioCodigo' })
  servicio: Servicio | null;

  @Column({ type: 'varchar', length: 20 })
  origen: OrigenGarantia;

  @Column({ type: 'date' })
  fechaInicio: string;

  @Index()
  @Column({ type: 'date' })
  fechaFin: string;

  @Column({ type: 'varchar', length: 300, nullable: true })
  cobertura: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
