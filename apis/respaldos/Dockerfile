# Servicio de respaldos automáticos (apartado 7.9): pg_dump 16 + tar + Node 22, sin privilegios.
FROM node:22-alpine
RUN apk add --no-cache postgresql16-client tar openssl
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY lib ./lib
COPY respaldar.js restaurar.js ./
# Destinos (volúmenes): se crean con el usuario del contenedor para que pueda escribir en ellos.
RUN mkdir -p /respaldos /copia && chown node:node /respaldos /copia
USER node
HEALTHCHECK --interval=5m --timeout=10s --start-period=2m CMD node respaldar.js --salud
CMD ["node", "respaldar.js", "--programado"]
