import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Ticket } from '../tickets/ticket.entity';
import { User } from '../usuarios/user.entity';

export type TipoNotificacion =
  | 'ticket_created'
  | 'ticket_assigned'
  | 'status_changed'
  | 'comment_added'
  | 'ticket_confirmed'
  | 'ticket_rejected'
  | 'sla_alert';

/** Notificación interna (campanita). Tabla `notification` del sistema existente. */
@Entity('notification')
export class Notification {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ name: 'userid', type: 'int' })
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userid' })
  user: User;

  @Column({ name: 'ticketid', type: 'int', nullable: true })
  ticketId: number | null;

  @ManyToOne(() => Ticket, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'ticketid' })
  ticket: Ticket | null;

  @Column({ type: 'varchar', length: 50 })
  type: TipoNotificacion;

  @Column({ type: 'text' })
  message: string;

  @Column({ default: false })
  isRead: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
