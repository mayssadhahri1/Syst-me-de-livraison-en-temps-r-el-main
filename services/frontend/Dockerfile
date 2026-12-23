# Contexte de build : le dossier services/
#   docker build -f services/frontend/Dockerfile services
# Image Nginx officielle non-root (uid 101, port 8080)
FROM nginxinc/nginx-unprivileged:stable-alpine
# envsubst remplace ${GATEWAY_ADDR} au démarrage du conteneur
COPY frontend/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY frontend/html/ /usr/share/nginx/html/
ENV GATEWAY_ADDR=api-gateway:3000
USER 101
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=5 \
    CMD wget -qO- http://127.0.0.1:8080/health/live || exit 1
