#!/usr/bin/env bash
# Régénère k8s/livraison.yaml (manifestes bruts) à partir du chart Helm.
source "$(dirname "$0")/common.sh"
need helm
{
  echo "# Généré par scripts/render-manifests.sh : ne pas modifier à la main."
  echo "# Déploiement sans Helm : kubectl apply -n livraison -f k8s/"
  printf 'apiVersion: v1\nkind: Namespace\nmetadata:\n  name: livraison\n'
  helm template livraison helm/livraison -n livraison -f helm/livraison/values-aws.yaml \
    | sed -E 's/^(# Source: .*)$/\1/; s/managed-by: Helm/managed-by: kubectl/'
} > k8s/livraison.yaml
echo "k8s/livraison.yaml mis à jour"
