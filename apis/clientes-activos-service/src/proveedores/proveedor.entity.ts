import { Column, CreateDateColumn, Entity, OneToMany, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { Activo } from '../activos/activo.entity';

/** Proveedor de equipos, identificado por su RUC. */
@Entity('proveedor')
export class Proveedor {
  @PrimaryColumn({ type: 'varchar', length: 11 })
  ruc: string;

  @Column({ length: 150 })
  razonSocial: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  contactoEmail: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  telefono: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @OneToMany(() => Activo, (a) => a.proveedor)
  activos: Activo[];
}
