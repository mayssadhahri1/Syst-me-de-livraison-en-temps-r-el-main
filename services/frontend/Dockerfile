# Contexte de build : le dossier services/
#   docker build -f services/frontend/Dockerfile services
#
# Alpine + son paquet nginx plutôt que l'image nginx officielle : les correctifs de
# sécurité arrivent plus vite et l'image ne contient que le nécessaire.
FROM alpine:3.24
RUN apk upgrade --no-cache && apk add --no-cache nginx
COPY frontend/nginx.conf.template /etc/nginx/nginx.conf.template
COPY frontend/html/ /usr/share/nginx/html/
ENV GATEWAY_ADDR=api-gateway:3000
# Utilisateur non-root ; seul /tmp est accessible en écriture
USER 101:101
EXPOSE 8080
STOPSIGNAL SIGQUIT
HEALTHCHECK --interval=10s --timeout=3s --retries=5 \
    CMD wget -qO- http://127.0.0.1:8080/health/live || exit 1
# L'adresse de la gateway est injectée au démarrage du conteneur
CMD ["sh", "-c", "sed \"s|__GATEWAY_ADDR__|$GATEWAY_ADDR|\" /etc/nginx/nginx.conf.template > /tmp/nginx.conf && exec nginx -e stderr -c /tmp/nginx.conf -g 'daemon off;'"]
