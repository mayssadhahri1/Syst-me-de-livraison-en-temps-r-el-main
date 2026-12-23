#!/usr/bin/env bash
# Supprime TOUTES les ressources AWS du projet. À lancer après chaque séance de travail.
source "$(dirname "$0")/common.sh"
need aws terraform kubectl
region=$(tf_out region) || die "Aucune infrastructure dans l'état Terraform"
read -rp "Supprimer le cluster, les données et les images ECR ? Taper 'supprimer' : " ok
[ "$ok" = supprimer ] || die "Annulé"

# Le Load Balancer et les disques EBS sont créés par Kubernetes, pas par Terraform :
# il faut les supprimer AVANT le cluster, sinon ils restent facturés et bloquent le VPC.
if use_cluster && kubectl get ns >/dev/null 2>&1; then
  say "Application, Load Balancer et volumes"
  # ArgoCD d'abord : sinon il recréerait l'Ingress que l'on supprime
  if kubectl get crd applications.argoproj.io >/dev/null 2>&1; then
    kubectl -n argocd delete application livraison --ignore-not-found --timeout=5m || die "Application ArgoCD non supprimée : relancer le script."
  fi
  kubectl delete ingress --all -A --timeout=5m || die "L'Ingress n'a pas été supprimé : le Load Balancer resterait facturé. Relancer le script."
  kubectl delete namespace livraison --ignore-not-found --timeout=5m
  kubectl delete pvc --all -A --timeout=5m
  for _ in $(seq 30); do [ -z "$(kubectl get pv -o name)" ] && break; sleep 5; done
fi

say "Clés d'accès de Jenkins"
# Créées à la main dans la console : inconnues de Terraform, et AWS refuse de supprimer un utilisateur qui en possède
user=$(tf_out jenkins_iam_user)
for key in $(aws iam list-access-keys --user-name "$user" --query 'AccessKeyMetadata[].AccessKeyId' --output text | tr -d '\r'); do
  aws iam delete-access-key --user-name "$user" --access-key-id "$key"
done

say "Terraform destroy"
terraform -chdir=terraform destroy -auto-approve

./scripts/verify-destroy.sh "$region"
