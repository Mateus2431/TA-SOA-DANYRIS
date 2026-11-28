import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createPrivateKey, createPublicKey, KeyObject, sign, verify, X509Certificate } from 'crypto';
import { readFileSync } from 'fs';
import type { Configuracion } from '../config/configuracion';
import { Problemas } from '../common/problema';

/** Documento firmado: el contenido, la firma y el certificado de quien firma (para verificarlo sin la API). */
export interface DocumentoFirmado<T> {
  documento: T;
  firma: {
    algoritmo: 'ECDSA-P384-SHA384';
    /** Firma DER en base64 sobre los bytes UTF-8 de `canonico`. */
    valor: string;
    /** Serialización exacta que se firmó (JSON con claves ordenadas). */
    canonico: string;
    certificado: string;
    emisor: string;
    huellaCertificadoSha256: string;
  };
}

/** JSON con las claves ordenadas: la misma entrada produce siempre los mismos bytes a firmar. */
export function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(',')}]`;
  if (valor && typeof valor === 'object') {
    const o = valor as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(valor);
}

/**
 * Firma digital de documentos del servicio (apartados 7.8.2 y 7.8.3): ECDSA P-384 con SHA-384 y un
 * certificado X.509 de firma emitido por la CA del laboratorio (clave exclusiva para este propósito,
 * montada como secreto de Docker). La firma se puede verificar con OpenSSL:
 *   openssl dgst -sha384 -verify <(openssl x509 -in firma.crt -pubkey -noout) -signature firma.der canonico.json
 */
@Injectable()
export class FirmaService {
  private readonly logger = new Logger('Firma');
  private readonly clave?: KeyObject;
  private readonly certificado?: X509Certificate;

  constructor(config: ConfigService) {
    const cfg = config.get<Configuracion>('app')!.firma;
    if (!cfg.claveArchivo || !cfg.certificadoArchivo) return;
    try {
      this.clave = createPrivateKey(readFileSync(cfg.claveArchivo));
      this.certificado = new X509Certificate(readFileSync(cfg.certificadoArchivo));
      if (!this.certificado.checkPrivateKey(this.clave)) throw new Error('la clave no corresponde al certificado');
      this.logger.log(
        `Firma de constancias con "${this.certificado.subject.replace(/\n/g, ', ')}" (vence ${this.certificado.validTo}).`,
      );
    } catch (e) {
      this.clave = undefined;
      this.certificado = undefined;
      this.logger.error(`No se pudo cargar la clave de firma: ${(e as Error).message}`);
    }
  }

  get disponible() {
    return Boolean(this.clave && this.certificado);
  }

  firmar<T>(documento: T): DocumentoFirmado<T> {
    if (!this.clave || !this.certificado) {
      throw Problemas.servicioNoDisponible(
        'La firma digital no está configurada (FIRMA_CLAVE_FILE y FIRMA_CERTIFICADO_FILE).',
      );
    }
    const texto = canonico(documento);
    const valor = sign('sha384', Buffer.from(texto, 'utf8'), { key: this.clave, dsaEncoding: 'der' });
    return {
      documento,
      firma: {
        algoritmo: 'ECDSA-P384-SHA384',
        valor: valor.toString('base64'),
        canonico: texto,
        certificado: this.certificado.toString(),
        emisor: this.certificado.issuer.replace(/\n/g, ', '),
        huellaCertificadoSha256: this.certificado.fingerprint256,
      },
    };
  }
}

/** Verifica un documento firmado: firma, coincidencia del contenido y (opcional) la cadena con la CA. */
export function verificarFirmado(d: DocumentoFirmado<unknown>, ca?: X509Certificate) {
  const cert = new X509Certificate(d.firma.certificado);
  const firmaValida = verify(
    'sha384',
    Buffer.from(d.firma.canonico, 'utf8'),
    createPublicKey(cert.publicKey.export({ type: 'spki', format: 'pem' })),
    Buffer.from(d.firma.valor, 'base64'),
  );
  const contenidoCoincide = canonico(d.documento) === d.firma.canonico;
  const emitidoPorCa = ca ? cert.verify(ca.publicKey) && cert.checkIssued(ca) : undefined;
  const vigente = Date.now() >= Date.parse(cert.validFrom) && Date.now() <= Date.parse(cert.validTo);
  return {
    valido: firmaValida && contenidoCoincide && emitidoPorCa !== false && vigente,
    firmaValida,
    contenidoCoincide,
    emitidoPorCa,
    vigente,
  };
}
