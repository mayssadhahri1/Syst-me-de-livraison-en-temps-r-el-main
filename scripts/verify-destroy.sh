#!/usr/bin/env bash
# Vérifie qu'il ne reste aucune ressource du projet. Usage : ./scripts/verify-destroy.sh [région]
source "$(dirname "$0")/common.sh"
need aws
region=${1:-eu-north-1}
reste=0
check() {
  local label=$1 out; shift
  out=$(aws "$@" --region "$region" --output text) || die "$label : vérification impossible"
  out=$(printf '%s' "$out" | tr -d '\r' | tr '\n\t' '  ')
  case $out in "" | None) out=aucun ;; *) reste=1 ;; esac
  printf '%-26s %s\n' "$label" "$out"
}
say "Ressources restantes ($region)"
check "Clusters EKS" eks list-clusters --query clusters
check "Load Balancers" elbv2 describe-load-balancers --query 'LoadBalancers[].LoadBalancerName'
check "Instances EC2" ec2 describe-instances --filters Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId'
check "Volumes EBS" ec2 describe-volumes --query 'Volumes[].VolumeId'
check "NAT Gateways" ec2 describe-nat-gateways --filter Name=state,Values=pending,available,deleting --query 'NatGateways[].NatGatewayId'
check "Adresses IP publiques" ec2 describe-addresses --query 'Addresses[].AllocationId'
check "Dépôts ECR" ecr describe-repositories --query "repositories[?starts_with(repositoryName,'livraison')].repositoryName"
check "Secrets" secretsmanager list-secrets --query "SecretList[?starts_with(Name,'livraison')].Name"
check "Utilisateur Jenkins" iam list-users --query "Users[?UserName=='livraison-jenkins-ci'].UserName"
[ "$reste" = 0 ] || die "Il reste des ressources, voir la liste ci-dessus"
say "Tout est supprimé"
