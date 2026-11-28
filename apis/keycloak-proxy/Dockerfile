# Punto de entrada público de Keycloak (sin dependencias externas: solo Node 22).
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json proxy.js ./
RUN mkdir -p /registros && chown node:node /registros
USER node
EXPOSE 8443
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=10 \
  CMD node -e "fetch('https://localhost:'+(process.env.PORT||8443)+'/realms/danyris/.well-known/openid-configuration').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "proxy.js"]
