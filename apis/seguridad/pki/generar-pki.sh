#!/bin/sh
# ─────────────────────────────────────────────────────────────────────────────────────────────
# PKI del laboratorio DANYRIS con OpenSSL (apartados 7.8.2 y 7.8.3 del plan de seguridad).
#
#   sh generar-pki.sh <carpeta-secretos> [--renovar]
#
# Genera, solo si no existen (con --renovar vuelve a emitir los certificados, sin cambiar la CA):
#   pki/ca/ca.key                 clave de la CA raíz del laboratorio (ECDSA P-384) — guardar fuera de línea
#   pki/ca.crt                    certificado de la CA (lo confían los servicios y el navegador)
#   pki/<servicio>.key|.crt       certificados TLS de servidor (ECDSA P-256, SHA-256, 365 días)
#   pki/firma-*.key|.crt          certificados de firma digital (ECDSA P-384, SHA-384, 365 días)
#   claves/*.txt                  contraseñas y claves aleatorias (generador seguro de OpenSSL)
#   wazuh/*.pem                   certificados del monitoreo (Wazuh indexer, manager, dashboard y admin;
#                                 RSA 3072 en PKCS#8, como exige OpenSearch), emitidos por la misma CA
#
# Los certificados son autofirmados por una CA propia y sirven SOLO para el laboratorio: en
# producción se emiten por una entidad de certificación acreditada (Ley N.° 27269).
# ─────────────────────────────────────────────────────────────────────────────────────────────
set -eu

DESTINO="${1:?Uso: generar-pki.sh <carpeta-secretos> [--renovar]}"
RENOVAR="${2:-}"
PKI="$DESTINO/pki"
CLAVES="$DESTINO/claves"
DIAS_CA=1825
DIAS=365

umask 077
mkdir -p "$PKI/ca" "$CLAVES"

log() { printf '  %s\n' "$*"; }

# ── CA raíz del laboratorio ─────────────────────────────────────────────────────────────────
if [ ! -f "$PKI/ca/ca.key" ]; then
  openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-384 -pkeyopt ec_param_enc:named_curve -out "$PKI/ca/ca.key"
  openssl req -x509 -new -key "$PKI/ca/ca.key" -sha384 -days "$DIAS_CA" \
    -subj "/C=PE/L=Lurin/O=DANYRIS S.A.C. (laboratorio)/OU=Seguridad de la informacion/CN=DANYRIS CA Raiz de Laboratorio" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -addext "subjectKeyIdentifier=hash" \
    -out "$PKI/ca.crt"
  log "CA raíz creada (ECDSA P-384, $DIAS_CA días)"
fi

# emitir <nombre> <curva> <hash> <usos> <eku|-> <SAN|->
emitir() {
  nombre="$1"; curva="$2"; hash="$3"; usos="$4"; eku="$5"; san="$6"
  if [ -f "$PKI/$nombre.crt" ] && [ "$RENOVAR" != "--renovar" ]; then return; fi
  [ -f "$PKI/$nombre.key" ] || openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:"$curva" -pkeyopt ec_param_enc:named_curve -out "$PKI/$nombre.key"
  ext="$PKI/.$nombre.ext"
  {
    echo "basicConstraints=critical,CA:FALSE"
    echo "keyUsage=critical,$usos"
    [ "$eku" = "-" ] || echo "extendedKeyUsage=$eku"
    [ "$san" = "-" ] || echo "subjectAltName=$san"
    echo "subjectKeyIdentifier=hash"
    echo "authorityKeyIdentifier=keyid,issuer"
  } > "$ext"
  openssl req -new -key "$PKI/$nombre.key" -subj "/C=PE/O=DANYRIS S.A.C. (laboratorio)/CN=$nombre" -out "$PKI/.$nombre.csr"
  openssl x509 -req -in "$PKI/.$nombre.csr" -CA "$PKI/ca.crt" -CAkey "$PKI/ca/ca.key" -CAcreateserial \
    -CAserial "$PKI/ca/ca.srl" -days "$DIAS" "-$hash" -extfile "$ext" -out "$PKI/$nombre.crt" 2>/dev/null
  rm -f "$ext" "$PKI/.$nombre.csr"
  log "certificado $nombre ($curva, $hash)"
}

# ── Certificados TLS de servidor: nombre en la red de Docker + localhost ──────────────────────
for s in keycloak gateway frontend tickets-service clientes-activos-service semantic-service db-tickets db-activos db-keycloak; do
  emitir "$s" P-256 sha256 "digitalSignature" "serverAuth" "DNS:$s,DNS:localhost,IP:127.0.0.1"
done

# ── Certificados de firma digital (una clave por propósito) ─────────────────────────────────
emitir firma-respaldos   P-384 sha384 "digitalSignature,nonRepudiation" "-" "-"
emitir firma-constancias P-384 sha384 "digitalSignature,nonRepudiation" "-" "-"

# ── Monitoreo (Wazuh 4.14): certificados RSA 3072 (PKCS#8) emitidos por la misma CA ─────────
# Los DN deben coincidir con plugins.security.nodes_dn / authcz.admin_dn de monitoreo/wazuh/wazuh.indexer.yml.
WAZUH="$DESTINO/wazuh"
mkdir -p "$WAZUH"
emitir_wazuh() { # emitir_wazuh <nombre> <eku> <SAN|->
  nombre="$1"; eku="$2"; san="$3"
  if [ -f "$WAZUH/$nombre.pem" ] && [ "$RENOVAR" != "--renovar" ]; then return; fi
  [ -f "$WAZUH/$nombre.key" ] || openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$WAZUH/$nombre.key" 2>/dev/null
  ext="$WAZUH/.$nombre.ext"
  {
    echo "basicConstraints=critical,CA:FALSE"
    echo "keyUsage=critical,digitalSignature,keyEncipherment"
    echo "extendedKeyUsage=$eku"
    [ "$san" = "-" ] || echo "subjectAltName=$san"
    echo "subjectKeyIdentifier=hash"
    echo "authorityKeyIdentifier=keyid,issuer"
  } > "$ext"
  openssl req -new -key "$WAZUH/$nombre.key" -subj "/C=PE/O=DANYRIS/OU=Monitoreo/CN=$nombre" -out "$WAZUH/.$nombre.csr"
  openssl x509 -req -in "$WAZUH/.$nombre.csr" -CA "$PKI/ca.crt" -CAkey "$PKI/ca/ca.key" -CAserial "$PKI/ca/ca.srl" \
    -days "$DIAS" -sha256 -extfile "$ext" -out "$WAZUH/$nombre.pem" 2>/dev/null
  rm -f "$ext" "$WAZUH/.$nombre.csr"
  log "certificado de monitoreo $nombre (RSA 3072)"
}
emitir_wazuh wazuh.indexer   "serverAuth,clientAuth" "DNS:wazuh.indexer,DNS:localhost,IP:127.0.0.1"
emitir_wazuh admin           "clientAuth"            "-"
emitir_wazuh wazuh.manager   "serverAuth,clientAuth" "DNS:wazuh.manager"
emitir_wazuh wazuh.dashboard "serverAuth,clientAuth" "DNS:wazuh.dashboard,DNS:localhost,IP:127.0.0.1"
cp "$PKI/ca.crt" "$WAZUH/root-ca.pem"

# ── Secretos aleatorios (nunca en el repositorio ni en variables visibles) ──────────────────
secreto() { # secreto <archivo> <bytes>
  [ -s "$CLAVES/$1" ] && return
  openssl rand -hex "$2" | tr -d '\n' > "$CLAVES/$1"
  log "secreto $1"
}
secreto postgres-tickets.txt 24
secreto postgres-activos.txt 24
secreto postgres-keycloak.txt 24
secreto tickets-app-db.txt 24
secreto respaldo-db.txt 24
secreto keycloak-admin.txt 24
secreto web-client-secret.txt 32
secreto tickets-admin-secret.txt 32
secreto session-secret.txt 32
# La clave de cifrado de respaldos se divide entre dos custodios: ninguna parte sola descifra.
secreto respaldo-clave-dba.txt 32
secreto respaldo-clave-rsi.txt 32

# Los contenedores leen los secretos como su propio usuario (no root): lectura para todos dentro
# de la carpeta, que solo se monta en el servicio que usa cada archivo (secretos de Docker).
chmod 755 "$DESTINO" "$PKI" "$CLAVES" "$WAZUH"
chmod 644 "$PKI"/*.crt "$PKI"/*.key "$CLAVES"/*.txt "$WAZUH"/*.pem "$WAZUH"/*.key
chmod 700 "$PKI/ca"
chmod 600 "$PKI/ca/ca.key"

openssl verify -CAfile "$PKI/ca.crt" "$PKI"/keycloak.crt "$PKI"/gateway.crt "$PKI"/frontend.crt "$PKI"/firma-respaldos.crt \
  "$WAZUH"/wazuh.indexer.pem "$WAZUH"/admin.pem "$WAZUH"/wazuh.manager.pem "$WAZUH"/wazuh.dashboard.pem > /dev/null
log "cadena de certificados verificada con OpenSSL"
