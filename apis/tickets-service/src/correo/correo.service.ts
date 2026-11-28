import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as nodemailer from 'nodemailer';
import { In, Repository } from 'typeorm';
import type { Configuracion } from '../config/configuracion';
import { User } from '../usuarios/user.entity';

/**
 * Envío de correos con la cuenta SMTP del administrador de la empresa (comportamiento heredado).
 * - Se controla con MAIL_ENABLED (desactivado en el entorno de demostración).
 * - Es "dispara y olvida": una falla de correo nunca bloquea ni hace fallar la operación de negocio.
 */
@Injectable()
export class CorreoService {
  private readonly logger = new Logger('Correo');
  private readonly habilitado: boolean;

  constructor(
    config: ConfigService,
    @InjectRepository(User) private readonly usuarios: Repository<User>,
  ) {
    this.habilitado = config.get<Configuracion>('app')!.correo.habilitado;
  }

  enviar(empresaId: number | null, destinatarios: (string | null | undefined)[], asunto: string, html: string) {
    const para = [...new Set(destinatarios.filter((d): d is string => !!d))];
    if (!this.habilitado || !empresaId || para.length === 0) return;
    void this.enviarAhora(empresaId, para, asunto, html);
  }

  private async enviarAhora(empresaId: number, para: string[], asunto: string, html: string) {
    try {
      const admin = await this.usuarios
        .createQueryBuilder('u')
        .addSelect('u.smtpPassword')
        .where({ empresaId, role: In(['admin', 'super-admi']) })
        .andWhere('u.smtpPassword IS NOT NULL')
        .getOne();
      if (!admin?.smtpPassword) {
        this.logger.warn(`La empresa ${empresaId} no tiene un administrador con SMTP configurado.`);
        return;
      }
      const transporte = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: admin.email, pass: admin.smtpPassword.trim() },
      });
      await transporte.sendMail({
        from: `"${admin.username}" <${admin.email}>`,
        to: para.join(','),
        subject: asunto,
        html,
      });
      this.logger.log(`Correo "${asunto}" enviado a ${para.length} destinatario(s).`);
    } catch (e) {
      this.logger.warn(`No se pudo enviar el correo "${asunto}": ${(e as Error).message}`);
    }
  }
}
