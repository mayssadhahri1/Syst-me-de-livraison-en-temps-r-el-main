#!/usr/bin/env bash
# Bonus : service mesh Istio + Kiali.
source "$(dirname "$0")/common.sh"
need aws terraform kubectl helm
use_cluster
v=1.32.2; repo=https://istio-release.storage.googleapis.com/charts

say "Istio $v"
helm upgrade --install istio-base base --repo $repo --version $v -n istio-system --create-namespace --wait
helm upgrade --install istiod istiod --repo $repo --version $v -n istio-system -f istio/istiod-values.yaml --wait --timeout 10m

say "Sidecars dans le namespace livraison"
kubectl label namespace livraison istio-injection=enabled --overwrite
kubectl apply -f istio/mesh.yaml
kubectl -n livraison rollout restart deployment
kubectl -n livraison rollout status deployment --timeout=10m

say "Kiali"
helm upgrade --install kiali-server kiali-server --repo https://kiali.org/helm-charts --version 2.36.1 \
  -n istio-system -f istio/kiali-values.yaml --wait --timeout 10m
say "Kiali : kubectl -n istio-system port-forward svc/kiali 20001:20001  ->  http://localhost:20001/kiali"
