import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Cliente } from '../clientes/cliente.entity';
import { Garantia } from '../garantias/garantia.entity';

export const TIPOS_SERVICIO = ['DESARROLLO_WEB', 'REDES', 'SOPORTE_TECNICO', 'OTRO'] as const;
export type TipoServicio = (typeof TIPOS_SERVICIO)[number];
export const ESTADOS_SERVICIO = ['ACTIVO', 'FINALIZADO', 'SUSPENDIDO'] as const;
export type EstadoServicio = (typeof ESTADOS_SERVICIO)[number];

/** Servicio contratado por un cliente (desarrollo web, redes, soporte técnico). */
@Entity('servicio')
export class Servicio {
  @PrimaryColumn({ type: 'varchar', length: 20 })
  codigo: string;

  @Column({ length: 120 })
  nombre: string;

  @Column({ type: 'varchar', length: 20 })
  tipo: TipoServicio;

  @Index()
  @Column({ type: 'varchar', length: 11 })
  clienteRuc: string;

  @ManyToOne(() => Cliente, (c) => c.servicios, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'clienteRuc' })
  cliente: Cliente;

  @Column({ type: 'date' })
  fechaInicio: string;

  @Column({ type: 'date', nullable: true })
  fechaFin: string | null;

  @Column({ type: 'varchar', length: 20, default: 'ACTIVO' })
  estado: EstadoServicio;

  @Column({ type: 'varchar', length: 500, nullable: true })
  descripcion: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @OneToMany(() => Garantia, (g) => g.servicio)
  garantias: Garantia[];
}
