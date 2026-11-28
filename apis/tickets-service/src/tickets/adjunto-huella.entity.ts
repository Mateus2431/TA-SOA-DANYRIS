import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Ticket } from './ticket.entity';

/**
 * Huellas criptográficas de cada adjunto (apartado 7.8.2: SHA-256 y SHA-512), calculadas al recibir el
 * archivo. Antes de servir una descarga se vuelve a calcular el SHA-512: si el archivo fue alterado en el
 * disco, la API lo informa en lugar de entregarlo.
 */
@Entity('adjunto_huella')
export class AdjuntoHuella {
  /** Nombre aleatorio con que se guardó el archivo (UUID + extensión). */
  @PrimaryColumn({ type: 'varchar', length: 64 })
  nombre: string;

  @Index()
  @Column({ type: 'int' })
  ticketId: number;

  @ManyToOne(() => Ticket, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ticketId' })
  ticket: Ticket;

  @Column({ type: 'char', length: 64 })
  sha256: string;

  @Column({ type: 'char', length: 128 })
  sha512: string;

  @Column({ type: 'int' })
  bytes: number;

  @CreateDateColumn({ type: 'timestamptz' })
  registrado: Date;
}
