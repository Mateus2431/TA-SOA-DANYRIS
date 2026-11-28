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
import { Proveedor } from '../proveedores/proveedor.entity';

export const TIPOS_ACTIVO = [
  'LAPTOP',
  'DESKTOP',
  'IMPRESORA',
  'MONITOR',
  'SWITCH',
  'ROUTER',
  'SERVIDOR',
  'OTRO',
] as const;
export type TipoActivo = (typeof TIPOS_ACTIVO)[number];

/** Equipo vendido o instalado, identificado por su número de serie (NI-02). */
@Entity('activo')
export class Activo {
  @PrimaryColumn({ type: 'varchar', length: 40 })
  serie: string;

  @Column({ type: 'varchar', length: 20 })
  tipo: TipoActivo;

  @Column({ length: 60 })
  marca: string;

  @Column({ length: 80 })
  modelo: string;

  @Index()
  @Column({ type: 'varchar', length: 11 })
  clienteRuc: string;

  @ManyToOne(() => Cliente, (c) => c.activos, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'clienteRuc' })
  cliente: Cliente;

  @Index()
  @Column({ type: 'varchar', length: 11, nullable: true })
  proveedorRuc: string | null;

  @ManyToOne(() => Proveedor, (p) => p.activos, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'proveedorRuc' })
  proveedor: Proveedor | null;

  @Column({ type: 'date', nullable: true })
  fechaVenta: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  comprobante: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  observaciones: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @OneToMany(() => Garantia, (g) => g.activo)
  garantias: Garantia[];
}
