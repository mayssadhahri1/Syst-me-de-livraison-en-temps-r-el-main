# Contexte de build : le dossier services/
#   docker build -f services/notification-service/Dockerfile services

# ---- Étape 1 : dépendances de production uniquement ----
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY common/package.json common/
COPY api-gateway/package.json api-gateway/
COPY order-service/package.json order-service/
COPY delivery-service/package.json delivery-service/
COPY notification-service/package.json notification-service/
RUN npm ci --omit=dev --no-audit --no-fund --workspace=notification-service --workspace=common

# ---- Étape 2 : image finale ----
FROM node:24-alpine
# npm est inutile à l'exécution : le retirer réduit l'image et les vulnérabilités.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn*
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY common/ ./common/
COPY notification-service/ ./notification-service/
# Utilisateur non-root "node" (uid 1000)
USER 1000:1000
EXPOSE 8080 50051
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --retries=5 \
    CMD wget -qO- http://127.0.0.1:8080/health/ready || exit 1
CMD ["node", "notification-service/index.js"]
