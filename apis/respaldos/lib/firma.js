'use strict';
/**
 * Firma digital del manifiesto de cada respaldo: ECDSA P-384 con SHA-384 y el certificado
 * "firma-respaldos" emitido por la CA del laboratorio (clave exclusiva para este propósito).
 * La firma es DER, compatible con:
 *   openssl x509 -in firma-respaldos.crt -pubkey -noout > pub.pem
 *   openssl dgst -sha384 -verify pub.pem -signature manifiesto.json.sig manifiesto.json
 */
const { createPrivateKey, sign, verify, X509Certificate } = require('crypto');
const { readFileSync } = require('fs');

function firmar(contenido, claveArchivo) {
  return sign('sha384', contenido, { key: createPrivateKey(readFileSync(claveArchivo)), dsaEncoding: 'der' });
}

/** Verifica la firma y que el certificado de firma esté vigente y emitido por la CA indicada. */
function verificarFirma(contenido, firma, certificadoPem, caPem) {
  const cert = new X509Certificate(certificadoPem);
  const firmaValida = verify('sha384', contenido, { key: cert.publicKey, dsaEncoding: 'der' }, firma);
  let cadenaValida = null;
  if (caPem) {
    const ca = new X509Certificate(caPem);
    cadenaValida = cert.checkIssued(ca) && cert.verify(ca.publicKey);
  }
  const ahora = Date.now();
  const vigente = ahora >= Date.parse(cert.validFrom) && ahora <= Date.parse(cert.validTo);
  return { firmaValida, cadenaValida, vigente, sujeto: cert.subject.replace(/\n/g, ', '), huellaSha256: cert.fingerprint256 };
}

module.exports = { firmar, verificarFirma };
