#!/usr/bin/env bash
# Test de bout en bout : crée une commande et attend sa livraison.
#   ./tests/smoke.sh http://localhost:8080          (Docker Compose)
#   ./tests/smoke.sh http://<adresse-du-load-balancer>
set -euo pipefail
base="${1:?Usage : smoke.sh <url>}"; base="${base%/}"

echo "1. Page d'accueil";      curl -fsS "$base/" | grep -q "Livraison en temps réel"
echo "2. Création (REST)"
id=$(curl -fsS -X POST "$base/api/orders" -H 'Content-Type: application/json' \
  -d '{"product":"Test smoke","quantity":1,"address":"Sousse"}' | sed -E 's/.*"id":([0-9]+).*/\1/')
echo "   commande n°$id"
echo "3. Lecture (GraphQL)"
curl -fsS -X POST "$base/api/graphql" -H 'Content-Type: application/json' \
  -d "{\"query\":\"{ order(id: $id) { product status } }\"}" | grep -q "Test smoke"
echo "4. Erreurs attendues (404, 400)"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$base/api/orders/999999999")" = 404 ]
[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$base/api/orders" -H 'Content-Type: application/json' -d '{}')" = 400 ]
echo "5. Livraison (Kafka)"
for _ in $(seq 60); do
  status=$(curl -fsS "$base/api/orders/$id" | sed -E 's/.*"status":"([a-z_]+)".*/\1/')
  if [ "$status" = delivered ]; then
    curl -fsS "$base/api/notifications?orderId=$id" | grep -q "est livrée"
    echo "OK : commande livrée, notifications reçues"; exit 0
  fi
  sleep 1
done
echo "ÉCHEC : statut $status après 60 s" >&2; exit 1
