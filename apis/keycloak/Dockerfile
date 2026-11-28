# Keycloak 26.8.2 con la carpeta del registro de eventos (volumen que lee Wazuh).
# El resto de la configuración llega por variables de entorno y secretos (docker-compose.yml).
FROM quay.io/keycloak/keycloak:26.8.2
USER root
RUN mkdir -p /registros && chown 1000:0 /registros && chmod 750 /registros
USER 1000
