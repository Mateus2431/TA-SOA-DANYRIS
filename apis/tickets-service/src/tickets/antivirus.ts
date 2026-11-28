import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream, rmSync } from 'fs';
import { connect } from 'net';
import type { Configuracion } from '../config/configuracion';
import { registrarEventoSeguridad } from '../common/eventos-seguridad';
import { ProblemaException } from '../common/problema';

type ConfigAntivirus = Configuracion['antivirus'];

/** Resultado de clamd para un archivo: limpio, o la firma de malware encontrada. */
export interface ResultadoAnalisis {
  limpio: boolean;
  firma?: string;
}

/**
 * Envía un archivo a clamd con el protocolo INSTREAM (bloques con longitud de 4 bytes big-endian y un
 * bloque vacío al final) y devuelve la respuesta: "stream: OK" o "stream: <Firma> FOUND".
 */
export function analizarConClamd(
  ruta: string,
  cfg: Pick<ConfigAntivirus, 'host' | 'puerto' | 'timeoutMs'>,
): Promise<ResultadoAnalisis> {
  return new Promise((resolver, rechazar) => {
    const socket = connect({ host: cfg.host, port: cfg.puerto });
    let respuesta = '';
    let terminado = false;
    const fin = (e?: Error, r?: ResultadoAnalisis) => {
      if (terminado) return;
      terminado = true;
      socket.destroy();
      if (e) rechazar(e);
      else resolver(r!);
    };
    socket.setTimeout(cfg.timeoutMs, () => fin(new Error(`clamd no respondió en ${cfg.timeoutMs} ms`)));
    socket.on('error', (e) => fin(e));
    socket.on('data', (d) => {
      respuesta += d.toString('utf8');
      if (respuesta.includes('\0')) socket.end();
    });
    socket.on('close', () => {
      const texto = respuesta.replace(/\0/g, '').trim();
      if (/:\s*OK$/.test(texto)) return fin(undefined, { limpio: true });
      const encontrado = /:\s*(.+)\s+FOUND$/.exec(texto);
      if (encontrado) return fin(undefined, { limpio: false, firma: encontrado[1] });
      fin(new Error(`Respuesta inesperada de clamd: ${texto || '(vacía)'}`));
    });
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      const lectura = createReadStream(ruta, { highWaterMark: 64 * 1024 });
      lectura.on('data', (bloque) => {
        const datos = bloque as Buffer;
        const longitud = Buffer.alloc(4);
        longitud.writeUInt32BE(datos.length, 0);
        socket.write(longitud);
        socket.write(datos);
      });
      lectura.on('end', () => socket.write(Buffer.alloc(4)));
      lectura.on('error', (e) => fin(e));
    });
  });
}

/**
 * Análisis antimalware de los adjuntos antes de registrarlos (control 8.7, prueba EICAR de la Tabla 43).
 * Si un archivo contiene malware se eliminan todos los de la solicitud, se registra el evento para Wazuh
 * y se responde 422. Si clamd no está disponible y el análisis es obligatorio, se responde 503.
 */
@Injectable()
export class AntivirusService {
  private readonly logger = new Logger('Antivirus');
  private readonly cfg: ConfigAntivirus;

  constructor(config: ConfigService) {
    this.cfg = config.get<Configuracion>('app')!.antivirus;
    if (!this.cfg.host) this.logger.warn('Análisis antimalware desactivado (CLAMAV_HOST no está definido).');
  }

  get habilitado() {
    return Boolean(this.cfg.host);
  }

  async analizar(archivos: Express.Multer.File[] | undefined, contexto: Record<string, unknown> = {}) {
    const lista = archivos ?? [];
    if (!this.cfg.host || lista.length === 0) return;
    const descartar = () => lista.forEach((a) => rmSync(a.path, { force: true }));
    for (const archivo of lista) {
      let resultado: ResultadoAnalisis;
      try {
        resultado = await analizarConClamd(archivo.path, this.cfg);
      } catch (e) {
        registrarEventoSeguridad('antivirus-no-disponible', { ...contexto, motivo: (e as Error).message });
        if (!this.cfg.obligatorio) {
          this.logger.warn(`No se pudo analizar "${archivo.originalname}": ${(e as Error).message}`);
          continue;
        }
        descartar();
        throw new ProblemaException(
          'servicio-no-disponible',
          'El análisis antimalware no está disponible en este momento. Intente adjuntar el archivo en unos minutos.',
        );
      }
      if (!resultado.limpio) {
        descartar();
        registrarEventoSeguridad('malware-detectado', {
          ...contexto,
          archivo: archivo.originalname,
          firma: resultado.firma,
        });
        throw new ProblemaException(
          'archivo-malicioso',
          `El archivo "${archivo.originalname}" fue rechazado por el análisis antimalware (${resultado.firma}).`,
        );
      }
    }
  }
}
