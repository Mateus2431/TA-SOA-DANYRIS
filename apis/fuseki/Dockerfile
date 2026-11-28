# Apache Jena Fuseki 6.2.0 (almacén RDF con protocolo SPARQL 1.1) para el grafo de conocimiento.
# 6.2.0 corrige CVE-2026-61372 (actualizaciones SPARQL que escapaban de las restricciones de archivos).
# La distribución oficial se descarga al construir la imagen y se verifica con su SHA-512 publicado por Apache.
FROM eclipse-temurin:21-jre-alpine

ARG FUSEKI_VERSION=6.2.0
ARG ORIGEN=https://archive.apache.org/dist/jena/binaries

RUN apk add --no-cache curl \
 && mkdir -p /opt && cd /opt \
 && curl -fsSL -o fuseki.tar.gz "${ORIGEN}/apache-jena-fuseki-${FUSEKI_VERSION}.tar.gz" \
 && curl -fsSL -o fuseki.tar.gz.sha512 "${ORIGEN}/apache-jena-fuseki-${FUSEKI_VERSION}.tar.gz.sha512" \
 && echo "$(cut -d' ' -f1 fuseki.tar.gz.sha512)  fuseki.tar.gz" | sha512sum -c - \
 && tar xzf fuseki.tar.gz \
 && mv "apache-jena-fuseki-${FUSEKI_VERSION}" fuseki \
 && rm fuseki.tar.gz fuseki.tar.gz.sha512 \
 && addgroup -S fuseki && adduser -S -G fuseki fuseki \
 && mkdir -p /fuseki/databases && chown -R fuseki:fuseki /fuseki

ENV FUSEKI_BASE=/fuseki/run \
    JAVA_OPTS="-Xmx1g"
USER fuseki
WORKDIR /opt/fuseki
EXPOSE 3030
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=10 \
  CMD wget -qO- http://127.0.0.1:3030/\$/ping > /dev/null || exit 1
# Dataset persistente TDB2 /danyris con consultas, actualizaciones y Graph Store (sin interfaz de administración).
CMD ["sh", "-c", "exec java $JAVA_OPTS -jar fuseki-server.jar --tdb2 --loc=/fuseki/databases/danyris --update /danyris"]
