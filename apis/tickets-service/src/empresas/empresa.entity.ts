import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../usuarios/user.entity';
import { Ticket } from '../tickets/ticket.entity';

/** Empresa cliente (tenant). Tabla `empresa` del sistema existente. */
@Entity('empresa')
export class Empresa {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  razonSocial: string;

  @Column()
  telefono: string;

  @Column()
  correoContacto: string;

  /** RUC: identificador común con el Servicio de Clientes y Activos (NI-01). */
  @Column({ unique: true, length: 11 })
  ruc: string;

  @Column({ type: 'varchar', nullable: true })
  logo: string | null;

  @OneToMany(() => User, (u) => u.empresa)
  users: User[];

  @OneToMany(() => Ticket, (t) => t.empresa)
  tickets: Ticket[];
}
