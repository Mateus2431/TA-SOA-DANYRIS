# Imagen de tickets-service. Se construye con la carpeta apis/ como contexto
# (docker compose lo hace automáticamente) para incluir los contratos OpenAPI.

# ── Etapa 1: compilación ─────────────────────────────────────────
FROM node:22-alpine AS compilacion
WORKDIR /app/tickets-service
COPY tickets-service/package.json tickets-service/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tickets-service/ ./
RUN npm run build && npm prune --omit=dev

# ── Etapa 2: ejecución ───────────────────────────────────────────
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app/tickets-service
COPY --from=compilacion /app/tickets-service/package.json ./
COPY --from=compilacion /app/tickets-service/node_modules ./node_modules
COPY --from=compilacion /app/tickets-service/dist ./dist
COPY contracts /app/contracts
# uploads: adjuntos; /registros: eventos de seguridad que lee Wazuh
RUN mkdir -p uploads /registros && chown node:node uploads /registros
USER node
EXPOSE 3001
# HTTPS cuando hay certificado (TLS_CERT_FILE); la CA del laboratorio llega por NODE_EXTRA_CA_CERTS.
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch((process.env.TLS_CERT_FILE?'https':'http')+'://localhost:'+(process.env.PORT||3001)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main"]
