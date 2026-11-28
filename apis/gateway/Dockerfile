# Imagen de gateway. Se construye con la carpeta apis/ como contexto
# (docker compose lo hace automáticamente) para incluir los contratos OpenAPI.

# ── Etapa 1: compilación ─────────────────────────────────────────
FROM node:22-alpine AS compilacion
WORKDIR /app/gateway
COPY gateway/package.json gateway/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY gateway/ ./
RUN npm run build && npm prune --omit=dev

# ── Etapa 2: ejecución ───────────────────────────────────────────
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app/gateway
COPY --from=compilacion /app/gateway/package.json ./
COPY --from=compilacion /app/gateway/node_modules ./node_modules
COPY --from=compilacion /app/gateway/dist ./dist
COPY contracts /app/contracts
# Carpeta del registro de accesos (volumen que lee Wazuh)
RUN mkdir -p /registros && chown node:node /registros
USER node
EXPOSE 3443 3000
# HTTPS cuando hay certificado (TLS_CERT_FILE); la CA del laboratorio llega por NODE_EXTRA_CA_CERTS.
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch((process.env.TLS_CERT_FILE?'https':'http')+'://localhost:'+(process.env.PORT||3443)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main"]
