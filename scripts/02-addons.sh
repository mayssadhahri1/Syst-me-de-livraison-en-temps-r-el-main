#!/usr/bin/env bash
# Installe les composants du cluster : ALB, autoscaler, External Secrets, Prometheus/Grafana, ArgoCD.
source "$(dirname "$0")/common.sh"
need aws terraform kubectl helm
use_cluster
region=$(tf_out region); cluster=$(tf_out cluster_name)
install() { helm upgrade --install "$@" --wait --timeout 10m; }

say "StorageClass gp3"
kubectl apply -f k8s/storageclass.yaml

say "AWS Load Balancer Controller"
install aws-load-balancer-controller aws-load-balancer-controller --repo https://aws.github.io/eks-charts \
  --version 3.8.0 -n kube-system \
  --set clusterName="$cluster" --set region="$region" --set vpcId="$(tf_out vpc_id)" \
  --set enableShield=false `# non disponible sur le Free Plan` \
  --set replicaCount=1 --set serviceAccount.name=aws-load-balancer-controller

say "Cluster Autoscaler"
install cluster-autoscaler cluster-autoscaler --repo https://kubernetes.github.io/autoscaler \
  --version 9.61.0 -n kube-system \
  --set autoDiscovery.clusterName="$cluster" --set awsRegion="$region" \
  --set image.tag=v1.36.2 \
  --set rbac.serviceAccount.name=cluster-autoscaler --set fullnameOverride=cluster-autoscaler

say "External Secrets Operator"
install external-secrets external-secrets --repo https://charts.external-secrets.io \
  --version 2.14.0 -n external-secrets --create-namespace

say "Prometheus + Grafana"
kubectl create namespace monitoring --dry-run=client -o yaml | kubectl apply -f -
sed "s|__REGION__|$region|" monitoring/eks/grafana-secret.yaml | kubectl apply -f -
kubectl -n monitoring wait externalsecret/grafana-admin --for=condition=Ready --timeout=120s
install monitoring kube-prometheus-stack --repo https://prometheus-community.github.io/helm-charts \
  --version 96.9.4 -n monitoring -f monitoring/eks/values.yaml

say "ArgoCD"
install argocd argo-cd --repo https://argoproj.github.io/argo-helm \
  --version 10.20.13 -n argocd --create-namespace -f argocd/values.yaml

say "Composants installés. Lancer le pipeline Jenkins (publie les images), puis ./scripts/03-app.sh"
