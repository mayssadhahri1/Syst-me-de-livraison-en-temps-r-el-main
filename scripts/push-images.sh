#!/usr/bin/env bash
# Secours : construit et publie les images sans Jenkins (même contrôle Trivy).
source "$(dirname "$0")/common.sh"
need aws docker terraform
registry=$(tf_out registry); tag="manuel-$(date +%Y%m%d%H%M%S)"
aws ecr get-login-password --region "$(tf_out region)" | docker login --username AWS --password-stdin "${registry%%/*}"
for s in api-gateway order-service delivery-service notification-service frontend; do
  say "$s"
  docker build --pull -t "$registry/$s:$tag" -f "services/$s/Dockerfile" services
  docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v trivy-cache:/root/.cache/ \
    aquasec/trivy:0.77.0 image --scanners vuln --no-progress --severity CRITICAL --exit-code 1 "$registry/$s:$tag"
  docker push "$registry/$s:$tag"
done
sed -i "s|^  tag:.*|  tag: \"$tag\"|" helm/livraison/values-aws.yaml
say "Images publiées ($tag). Envoyer helm/livraison/values-aws.yaml sur GitHub."
