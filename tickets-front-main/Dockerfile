# Consumidor web (Next.js con patrón BFF). La configuración (Keycloak, API Gateway, clave de sesión)
# se lee al ejecutar, en el servidor; el navegador solo habla con este servidor, por HTTPS.

FROM node:22-alpine AS compilacion
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-alpine
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HTTPS_PORT=4443 \
    HTTP_REDIRECT_PORT=4000 \
    NEXT_PORT=3000
WORKDIR /app
COPY --from=compilacion --chown=node:node /app/.next/standalone ./
COPY --from=compilacion --chown=node:node /app/.next/static ./.next/static
COPY --chown=node:node servidor-tls.mjs ./
USER node
EXPOSE 4443 4000
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('https://localhost:'+process.env.HTTPS_PORT+'/login').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# servidor-tls.mjs termina TLS (1.3/1.2 AEAD) y reenvía a server.js de Next.js, que solo escucha en 127.0.0.1.
CMD ["node", "servidor-tls.mjs"]
