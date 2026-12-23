# shellcheck shell=bash
# Fonctions partagées (chargé par les autres scripts)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export MSYS_NO_PATHCONV=1 # Git Bash : ne pas transformer les chemins

say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die() { printf '\033[1;31mERREUR : %s\033[0m\n' "$*" >&2; exit 1; }
need() { for c in "$@"; do command -v "$c" >/dev/null || die "$c n'est pas installé (voir README, Prérequis)"; done; }
tf_out() { terraform -chdir=terraform output -raw "$1"; }

# Vérifie que kubectl vise bien le cluster du projet avant toute action
use_cluster() {
  aws eks update-kubeconfig --region "$(tf_out region)" --name "$(tf_out cluster_name)" --alias livraison >/dev/null
  kubectl config use-context livraison >/dev/null
}
