#!/usr/bin/env bash
# Déploie l'application.  Par défaut avec ArgoCD ; avec --helm : directement avec Helm.
source "$(dirname "$0")/common.sh"
need aws terraform kubectl helm
use_cluster

if [ "${1:-}" = "--helm" ]; then
  say "Déploiement direct avec Helm"
  helm upgrade --install livraison helm/livraison -n livraison --create-namespace \
    -f helm/livraison/values-aws.yaml --wait --timeout 10m
else
  say "Déploiement avec ArgoCD"
  git fetch -q origin main
  git show origin/main:helm/livraison/values-aws.yaml | grep -q "$(tf_out registry)" \
    || die "values-aws.yaml n'est pas à jour sur GitHub : faire git push d'abord"
  ! git show origin/main:helm/livraison/values-aws.yaml | grep -q 'tag: "initial"' \
    || die "Aucune image publiée : lancer d'abord le pipeline Jenkins"
  kubectl apply -f argocd/application.yaml
  kubectl -n argocd wait application/livraison --for=jsonpath='{.status.health.status}'=Healthy --timeout=15m
fi

say "Attente du Load Balancer"
for _ in $(seq 60); do
  host=$(kubectl -n livraison get ingress livraison -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')
  if [ -n "$host" ] && curl -fsS -m 5 -o /dev/null "http://$host/"; then
    kubectl -n livraison get pods,svc,ingress,hpa
    say "Application : http://$host"
    exit 0
  fi
  sleep 10
done
die "Load Balancer non joignable : kubectl -n livraison describe ingress livraison"
