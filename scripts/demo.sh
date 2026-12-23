#!/usr/bin/env bash
# Démonstration complète : accès locaux, preuves, autoscaling, Istio + Kiali.
#   ./scripts/demo.sh           tout
#   ./scripts/demo.sh --istio   reprendre à l'étape Istio (accès + mesh)
# Le déroulement est enregistré dans demo.log et les preuves (texte) dans docs/captures/.
source "$(dirname "$0")/common.sh"
need aws terraform kubectl helm curl
only_istio=; [ "${1:-}" = "--istio" ] && only_istio=1
exec > >(tee demo.log) 2>&1
out=docs/captures
trap 'kill $(jobs -p) 2>/dev/null || true' EXIT
use_cluster

# Enregistre une commande et son résultat :  proof <fichier> <commande...>
proof() { local f="$out/$1"; shift; { echo "\$ $*"; "$@"; echo; } 2>&1 | tee -a "$f"; }
# Tunnel relancé automatiquement s'il se coupe
tunnel() { while true; do kubectl -n "$1" port-forward "$2" "$3" >/dev/null 2>&1 || true; sleep 2; done & }

say "1/5 ArgoCD en HTTP derrière le tunnel"
kubectl -n argocd patch configmap argocd-cmd-params-cm --type merge -p '{"data":{"server.insecure":"true"}}'
kubectl -n argocd rollout restart deployment argocd-server
kubectl -n argocd rollout status deployment argocd-server --timeout=5m

say "2/5 Tunnels"
tunnel argocd svc/argocd-server 8088:80
tunnel monitoring svc/monitoring-grafana 3001:80
tunnel monitoring svc/monitoring-kube-prometheus-prometheus 9090:9090

host=$(kubectl -n livraison get ingress livraison -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')

if [ -z "$only_istio" ]; then
say "3/5 État du déploiement"
rm -f "$out"/08-pods.txt "$out"/10-argocd.txt "$out"/13-autoscaling.txt "$out"/15-secrets.txt
proof 08-pods.txt kubectl get nodes
proof 08-pods.txt kubectl -n livraison get pods,svc,ingress,hpa,pvc
proof 10-argocd.txt kubectl -n argocd get application livraison
proof 15-secrets.txt kubectl -n livraison get secretstore,externalsecret

say "4/5 Autoscaling : test de charge k6 (environ 5 minutes)"
kubectl -n livraison delete pod k6 --ignore-not-found --wait
( for _ in $(seq 24); do echo "--- $(date +%H:%M:%S)"; kubectl -n livraison get hpa; sleep 15; done > "$out/13-autoscaling.txt" 2>&1 ) &
sampler=$!
kubectl -n livraison run k6 --rm -i --restart=Never --labels=sidecar.istio.io/inject=false \
  --image=grafana/k6:1.2.3 -- run --quiet - < tests/charge.js || echo "k6 terminé avec un avertissement (seuil dépassé ou connexion coupée)"
wait "$sampler" || true
proof 13-autoscaling.txt kubectl -n livraison get events --field-selector reason=SuccessfulRescale
proof 13-autoscaling.txt kubectl get nodes

fi

say "5/5 Istio + Kiali"
rm -f "$out/14-istio.txt"
./scripts/04-bonus-istio.sh
tunnel istio-system svc/kiali 20001:20001
proof 14-istio.txt kubectl -n istio-system get pods
proof 14-istio.txt kubectl -n livraison get pods

echo "Vérification de l'application à travers le mesh"
./tests/smoke.sh "http://$host" || echo "ÉCHEC du test de bout en bout"

say "TERMINÉ. Laisser cette fenêtre ouverte : elle garde les accès locaux et envoie un peu de trafic."
echo "ArgoCD      http://localhost:8088"
echo "Grafana     http://localhost:3001"
echo "Prometheus  http://localhost:9090/targets"
echo "Kiali       http://localhost:20001/kiali"
while true; do
  curl -s -m 5 -o /dev/null "http://$host/api/orders" || true
  curl -s -m 5 -o /dev/null -X POST "http://$host/api/graphql" -H 'Content-Type: application/json' \
    -d '{"query":"{ orders(limit: 3) { id delivery { courier } } notifications(limit: 3) { id } }"}' || true
  sleep 1
done
