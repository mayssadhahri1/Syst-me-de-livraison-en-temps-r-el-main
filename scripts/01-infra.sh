#!/usr/bin/env bash
# Crée l'infrastructure AWS (environ 20 minutes) et prépare values-aws.yaml.
source "$(dirname "$0")/common.sh"
need aws terraform kubectl
aws sts get-caller-identity >/dev/null || die "AWS CLI non connecté : lancer aws login"
[ -f terraform/terraform.tfvars ] || die "Copier terraform/terraform.tfvars.example en terraform/terraform.tfvars et mettre votre e-mail"

region=$(sed -nE '/variable "region"/,/}/s/.*default *= *"(.*)"/\1/p' terraform/variables.tf)
[ "$(aws configure get region | tr -d '\r')" = "$region" ] || die "Région AWS CLI différente de $region : lancer aws configure set region $region"

say "Terraform"
terraform -chdir=terraform init -input=false
terraform -chdir=terraform apply   # affiche le plan et demande confirmation

say "Configuration de helm/livraison/values-aws.yaml"
values=helm/livraison/values-aws.yaml
sed -i "s|^  registry:.*|  registry: $(tf_out registry)|; s|^  region:.*|  region: $(tf_out region)|" "$values"
rds=$(tf_out rds_endpoint)
if [ -n "$rds" ] && ! grep -q '^postgresql:' "$values"; then
  printf '\npostgresql:\n  enabled: false\n\ndatabase:\n  host: %s\n  ssl: require\n' "$rds" >> "$values"
fi

use_cluster
kubectl get nodes
say "Infrastructure prête. Envoyer values-aws.yaml sur GitHub, puis lancer ./scripts/02-addons.sh"
