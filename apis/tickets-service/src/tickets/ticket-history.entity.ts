import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from '../usuarios/user.entity';
import { Ticket } from './ticket.entity';

/** Registro de cambios de un ticket (RF-07). Tabla `ticket_history` del sistema existente. */
@Entity('ticket_history')
export class TicketHistory {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'int' })
  ticketId: number;

  @ManyToOne(() => Ticket, (t) => t.histories, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ticketId' })
  ticket: Ticket;

  @Column({ type: 'int', nullable: true })
  actualizadoPorId: number | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'actualizadoPorId' })
  actualizadoPor: User | null;

  @Column({ type: 'varchar', nullable: true })
  statusAnterior: string | null;

  @Column({ type: 'varchar', nullable: true })
  statusNuevo: string | null;

  @Column({ type: 'varchar', nullable: true })
  prioridadAnterior: string | null;

  @Column({ type: 'varchar', nullable: true })
  prioridadNueva: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  fecha: Date;

  @Column({ type: 'text', nullable: true })
  mensaje: string | null;

  @Column('simple-json', { nullable: true })
  adjuntoNombre: string[] | null;
}
