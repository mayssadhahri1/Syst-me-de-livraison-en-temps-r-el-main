#!/usr/bin/env bash
# Affiche les identifiants puis ouvre Grafana, Prometheus et ArgoCD en local (Ctrl+C pour arrêter).
source "$(dirname "$0")/common.sh"
need aws terraform kubectl
use_cluster
secret() { kubectl -n "$1" get secret "$2" -o jsonpath="{.data.$3}" | base64 -d; }
echo "Grafana     http://localhost:3001    admin / $(secret monitoring grafana-admin password)"
echo "ArgoCD      https://localhost:8443   admin / $(secret argocd argocd-initial-admin-secret password)"
echo "Prometheus  http://localhost:9090"
trap 'kill $(jobs -p) 2>/dev/null' EXIT
kubectl -n monitoring port-forward svc/monitoring-grafana 3001:80 >/dev/null &
kubectl -n argocd port-forward svc/argocd-server 8443:443 >/dev/null &
kubectl -n monitoring port-forward svc/monitoring-kube-prometheus-prometheus 9090:9090 >/dev/null &
wait
