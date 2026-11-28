# Imagen de semantic-service. Se construye con la carpeta apis/ como contexto para incluir los contratos.

# ── Etapa 1: compilación ─────────────────────────────────────────
FROM node:22-alpine AS compilacion
WORKDIR /app/semantic-service
COPY semantic-service/package.json semantic-service/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY semantic-service/ ./
RUN npm run build && npm prune --omit=dev

# ── Etapa 2: ejecución ───────────────────────────────────────────
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app/semantic-service
COPY --from=compilacion /app/semantic-service/package.json ./
COPY --from=compilacion /app/semantic-service/node_modules ./node_modules
COPY --from=compilacion /app/semantic-service/dist ./dist
COPY --from=compilacion /app/semantic-service/ontologia ./ontologia
COPY contracts /app/contracts
USER node
EXPOSE 3003
# HTTPS cuando hay certificado (TLS_CERT_FILE); la CA del laboratorio llega por NODE_EXTRA_CA_CERTS.
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch((process.env.TLS_CERT_FILE?'https':'http')+'://localhost:'+(process.env.PORT||3003)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main"]
