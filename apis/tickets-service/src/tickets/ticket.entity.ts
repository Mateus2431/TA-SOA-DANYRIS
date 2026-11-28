import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Empresa } from '../empresas/empresa.entity';
import { User } from '../usuarios/user.entity';
import { TicketHistory } from './ticket-history.entity';

export const ESTADOS = ['no iniciado', 'asignado', 'en proceso', 'resuelto', 'completado'] as const;
export type Estado = (typeof ESTADOS)[number];

export const PRIORIDADES = ['muy_bajo', 'bajo', 'media', 'alta', 'muy_alta'] as const;
export type Prioridad = (typeof PRIORIDADES)[number];

export const TIPOS = ['requerimiento', 'incidencia', 'consulta'] as const;
export type Tipo = (typeof TIPOS)[number];

export enum Categoria {
  MANTENIMIENTO = 'MANTENIMIENTO',
  HARDWARE = 'HARDWARE',
  SOFTWARE = 'SOFTWARE',
  REDES = 'REDES',
  OTROS = 'OTROS',
}

/** Ticket de soporte. Tabla `ticket` del sistema existente + vínculo con activos (RF-12). */
@Entity('ticket')
export class Ticket {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Index()
  @Column({ type: 'varchar', default: 'no iniciado' })
  status: Estado;

  @Column({ type: 'varchar', default: 'media' })
  prioridad: Prioridad;

  @Column({ type: 'varchar', default: 'incidencia' })
  tipo: Tipo;

  @Column({ type: 'text', default: Categoria.OTROS })
  categoria: Categoria;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt: Date | null;

  @Index()
  @Column({ type: 'int', nullable: true })
  empresaId: number | null;

  @ManyToOne(() => Empresa, (e) => e.tickets, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'empresaId' })
  empresa: Empresa;

  @Index()
  @Column({ type: 'int' })
  creatorId: number;

  @ManyToOne(() => User, (u) => u.createdTickets)
  @JoinColumn({ name: 'creatorId' })
  creator: User;

  @Index()
  @Column({ type: 'int', nullable: true })
  assignedToId: number | null;

  @ManyToOne(() => User, (u) => u.assignedTickets, { nullable: true })
  @JoinColumn({ name: 'assignedToId' })
  assignedTo: User | null;

  @Column({ type: 'int', nullable: true })
  usuarioSolicitanteId: number | null;

  @ManyToOne(() => User, (u) => u.ticketsSolicitados, { nullable: true })
  @JoinColumn({ name: 'usuarioSolicitanteId' })
  usuarioSolicitante: User | null;

  @Column('simple-json', { nullable: true })
  archivoNombre: string[] | null;

  @Column({ default: false })
  confirmadoPorUsuario: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  fechaConfirmacion: Date | null;

  @Column({ default: false })
  rechazadoPorUsuario: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  fechaRechazo: Date | null;

  /** Número de serie del equipo afectado (identificador común con Clientes y Activos). */
  @Index()
  @Column({ type: 'varchar', length: 40, nullable: true })
  activoSerie: string | null;

  /** Código del servicio contratado afectado. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  servicioCodigo: string | null;

  @Column({ type: 'int', nullable: true })
  slaTotalMinutos: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  slaStartAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  slaGreenEndAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  slaYellowEndAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  deadlineAt: Date | null;

  @OneToMany(() => TicketHistory, (h) => h.ticket)
  histories: TicketHistory[];
}
