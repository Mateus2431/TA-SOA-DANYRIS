import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { Empresa } from '../empresas/empresa.entity';
import type { Rol } from '../auth/usuario-actual';
import { Ticket } from '../tickets/ticket.entity';

/** Usuario del sistema. Tabla `user` del sistema existente. */
@Entity('user')
export class User {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ unique: true })
  username: string;

  @Column({ unique: true })
  email: string;

  /**
   * Id. de la cuenta en Keycloak (proveedor de identidad). Las contraseñas y el segundo factor viven
   * solo en Keycloak (Argon2); el Servicio de Tickets ya no guarda credenciales.
   */
  @Index({ unique: true, where: '"keycloakId" IS NOT NULL' })
  @Column({ type: 'varchar', length: 36, nullable: true })
  keycloakId: string | null;

  @Column({ type: 'varchar', length: 20, default: 'user' })
  role: Rol;

  @Index()
  @Column({ type: 'int', nullable: true })
  empresaId: number | null;

  @ManyToOne(() => Empresa, (e) => e.users, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'empresaId' })
  empresa: Empresa | null;

  @Column({ default: true })
  isActive: boolean;

  /** Contraseña de aplicación SMTP del administrador (solo para enviar correos). */
  @Column({ type: 'varchar', nullable: true, select: false })
  smtpPassword: string | null;

  @OneToMany(() => Ticket, (t) => t.creator)
  createdTickets: Ticket[];

  @OneToMany(() => Ticket, (t) => t.assignedTo)
  assignedTickets: Ticket[];

  @OneToMany(() => Ticket, (t) => t.usuarioSolicitante)
  ticketsSolicitados: Ticket[];
}
