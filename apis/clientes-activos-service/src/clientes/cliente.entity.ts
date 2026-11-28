import { Column, CreateDateColumn, Entity, OneToMany, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { Activo } from '../activos/activo.entity';
import { Servicio } from '../servicios/servicio.entity';

/** Cliente identificado por su RUC (identificador común entre fuentes, NI-01). */
@Entity('cliente')
export class Cliente {
  @PrimaryColumn({ type: 'varchar', length: 11 })
  ruc: string;

  @Column({ length: 150 })
  razonSocial: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  direccion: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  contactoNombre: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  contactoEmail: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  contactoTelefono: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @OneToMany(() => Activo, (a) => a.cliente)
  activos: Activo[];

  @OneToMany(() => Servicio, (s) => s.cliente)
  servicios: Servicio[];
}
