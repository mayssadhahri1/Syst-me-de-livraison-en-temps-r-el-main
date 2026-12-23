# Système de livraison en temps réel : déploiement DevOps sur AWS

Mini-projet DevOps 2026-27. Application microservices conteneurisée, construite et analysée par Jenkins, publiée sur Amazon ECR, déployée sur Amazon EKS avec Helm et ArgoCD, observée avec Prometheus et Grafana.

![Architecture AWS](docs/architecture.svg)

## 1. L'application

| Service | Rôle | Technologie |
|---|---|---|
| `frontend` | Page web : commande, carte des livreurs, notifications | HTML/JS, Nginx |
| `api-gateway` | Point d'entrée REST, GraphQL et temps réel (SSE) | Node.js, Express |
| `order-service` | Crée les commandes, publie `orders.created` | Node.js, gRPC, PostgreSQL, Kafka |
| `delivery-service` | Affecte un livreur, simule le GPS, publie `deliveries.updated` | Node.js, gRPC, PostgreSQL, Kafka |
| `notification-service` | Crée une notification à chaque changement de statut | Node.js, gRPC, PostgreSQL, Kafka |

Une commande passe par `pending`, `assigned`, `in_transit`, puis `delivered`.

### Adaptations par rapport au projet d'origine

Le dépôt de l'année dernière contenait l'API Gateway, avec des données en mémoire et des appels gRPC et GraphQL simulés. Pour le déploiement cloud :

- les routes d'origine (`POST /orders`, `GET /orders`, `GET /orders/:id`, `POST /graphql`) sont conservées ;
- gRPC et GraphQL sont réels, et les données sont dans PostgreSQL ;
- les services commande, livraison et notification, le frontend et Kafka ont été ajoutés ;
- `apollo-server-express` (version 3, plus maintenue) est remplacé par la bibliothèque `graphql` ;
- toute la configuration vient de variables d'environnement ;
- chaque microservice expose `/health/live`, `/health/ready` et `/metrics`.

### API

| Méthode | Route (préfixe `/api` via le frontend) | Description |
|---|---|---|
| POST | `/orders` | Créer : `{"product":"Pizza","quantity":2,"address":"Sousse"}` |
| GET | `/orders`, `/orders/:id` | Lire les commandes |
| GET | `/orders/:id/delivery` | Livreur et position |
| GET | `/notifications?orderId=1` | Notifications |
| GET | `/events` | Flux temps réel (Server-Sent Events) |
| POST | `/graphql` | `orders`, `order(id)`, `notifications`, `createOrder` |

## 2. Contenu du dépôt

| Dossier | Contenu |
|---|---|
| `services/` | Code source, un `Dockerfile` par service, tests unitaires |
| `docker-compose.yml` | Environnement local complet, avec Prometheus et Grafana |
| `Jenkinsfile`, `jenkins/` | Pipeline CI et image Jenkins prête à l'emploi |
| `helm/livraison/` | Chart Helm, dashboard Grafana, alertes Prometheus |
| `k8s/` | Manifestes Kubernetes bruts, générés depuis le chart |
| `argocd/` | Application ArgoCD (GitOps) |
| `monitoring/` | Configuration Prometheus/Grafana, locale et EKS |
| `terraform/` | VPC, EKS, ECR, IAM, Secrets Manager, Budgets, RDS (bonus IaC) |
| `istio/` | Istio et Kiali (bonus) |
| `scripts/`, `tests/` | Déploiement, suppression, test de bout en bout, test de charge |

## 3. Prérequis

Sous Windows, dans PowerShell :

```powershell
winget install Docker.DockerDesktop Git.Git Amazon.AWSCLI Hashicorp.Terraform Kubernetes.kubectl Helm.Helm
```

Rouvrir ensuite un terminal **Git Bash** : toutes les commandes suivantes s'y lancent, à la racine du dépôt.

Compte AWS (nouvelle console avec projets, région fixe `eu-north-1`) :

```bash
aws login --region eu-north-1     # ouvre le navigateur ; choisir le projet
aws configure set region eu-north-1
aws sts get-caller-identity
```

Les identifiants obtenus sont temporaires (12 h) et renouvelés automatiquement : aucune clé d'administration n'est stockée. Pour un compte AWS classique, utiliser `aws login` avec un utilisateur IAM d'administration protégé par MFA, jamais le compte root. Pour une autre région, changer `region` dans `terraform/variables.tf`.

## 4. Exécution locale

```bash
cp .env.example .env          # puis choisir les mots de passe
docker compose up --build -d
./tests/smoke.sh http://localhost:8080
```

| Adresse | Service |
|---|---|
| http://localhost:8080 | Application |
| http://localhost:3001 | Grafana (`admin` / `GRAFANA_PASSWORD`) |
| http://localhost:9090 | Prometheus |

Arrêt : `docker compose down` (ajouter `-v` pour effacer les données).

## 5. Déploiement sur AWS

> **La facturation commence à l'étape 5.1.** Lancer `./scripts/destroy.sh` à la fin de chaque séance.

### 5.1 Infrastructure (environ 20 minutes)

```bash
cp terraform/terraform.tfvars.example terraform/terraform.tfvars   # y mettre votre e-mail
./scripts/01-infra.sh                                              # répondre "yes"
git add helm/livraison/values-aws.yaml terraform/.terraform.lock.hcl
git commit -m "config: registre ECR" && git push
```

### 5.2 Composants du cluster (environ 10 minutes)

```bash
./scripts/02-addons.sh
```

Installe l'AWS Load Balancer Controller, le Cluster Autoscaler, External Secrets, Prometheus/Grafana et ArgoCD.

### 5.3 Pipeline Jenkins

```bash
docker compose -f jenkins/docker-compose.yml up -d --build
docker compose -f jenkins/docker-compose.yml exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword
```

1. Ouvrir http://localhost:8081 et coller le mot de passe. Choisir « Select plugins to install » puis « None » : les plugins sont déjà dans l'image.
2. **Clé AWS** : console AWS > IAM > Users > `livraison-jenkins-ci` > Security credentials > Create access key. Cet utilisateur peut seulement pousser des images dans ECR.
3. **Token GitHub** : GitHub > Settings > Developer settings > Fine-grained tokens, limité à ce dépôt, permission « Contents: Read and write ».
4. Dans Jenkins, Manage Jenkins > Credentials, créer deux entrées « Username with password » :
   - ID `aws-ecr` : Access Key ID / Secret Access Key ;
   - ID `github-token` : nom d'utilisateur GitHub / token.
5. New Item > Pipeline > « Pipeline script from SCM » > Git, URL du dépôt, branche `*/main`, Script Path `Jenkinsfile`.
6. Lancer « Build Now ».

Étapes : tests, build, scan Trivy (échec si vulnérabilité critique), push ECR avec le tag `<build>-<commit>`, puis mise à jour du tag dans Git. Jenkins vérifie ensuite le dépôt toutes les 5 minutes.

Si Trivy bloque le pipeline, lire le rapport archivé dans le build, mettre à jour l'image de base ou la dépendance concernée, puis relancer.

### 5.4 Application

```bash
git pull                  # récupère le tag écrit par Jenkins
./scripts/03-app.sh       # avec ArgoCD ; ajouter --helm pour un déploiement Helm direct
```

Le script affiche l'adresse publique du Load Balancer. Test :

```bash
./tests/smoke.sh http://<adresse-du-load-balancer>
```

### 5.5 Supervision

```bash
./scripts/access.sh       # affiche les mots de passe et ouvre les accès locaux
```

- **Grafana**, http://localhost:3001 : dashboard « Livraison en temps réel », plus les dashboards du cluster fournis par kube-prometheus-stack.
- **Prometheus**, http://localhost:9090 : Status > Targets et Alerts.
- **ArgoCD**, http://localhost:8088.

Alertes définies : service indisponible, plus de 5 % d'erreurs 5xx, latence p95 supérieure à 1 s, échecs de traitement Kafka.

## 6. Bonus

| Bonus | Où | Démonstration |
|---|---|---|
| Terraform | `terraform/` | `01-infra.sh` crée tout, `destroy.sh` supprime tout |
| Istio + Kiali | `istio/` | `./scripts/04-bonus-istio.sh`, puis ouvrir Kiali et générer du trafic |
| Autoscaling | HPA dans le chart, Cluster Autoscaler | Test de charge ci-dessous |
| Secrets Manager | `terraform/secrets.tf`, `externalsecret.yaml` | `kubectl -n livraison get externalsecret` |
| Amazon RDS | `enable_rds = true` avant `01-infra.sh` | PostgreSQL managé à la place du StatefulSet |
| CloudWatch | `enable_cloudwatch = true` | Container Insights et logs |

Test de charge et autoscaling, dans deux terminaux :

```bash
kubectl -n livraison get hpa -w
kubectl -n livraison run k6 --rm -i --restart=Never --labels=sidecar.istio.io/inject=false \
  --image=grafana/k6:1.2.3 -- run - < tests/charge.js
```

Amazon MSK n'est pas provisionné, à cause de son coût pour une démonstration. L'application y est prête : `kafka.enabled=false`, `kafka.brokers=<brokers>`, `kafka.ssl="true"` et `kafka.replication="2"`.

## 7. Sécurité

- Aucun identifiant dans Git : `.env`, `terraform.tfvars` et l'état Terraform sont ignorés.
- Mots de passe générés par Terraform, stockés dans AWS Secrets Manager, lus par External Secrets.
- Un rôle IAM par composant (EKS Pod Identity), limité au nécessaire. Jenkins ne peut que pousser dans les 5 dépôts ECR du projet et n'a aucun accès au cluster.
- Conteneurs non-root, sans capabilities Linux ; système de fichiers en lecture seule, sauf Kafka.
- Noeuds en sous-réseaux privés ; seul le Load Balancer est public. Grafana, Prometheus, ArgoCD et Kiali ne sont pas exposés.
- Tags ECR immuables, scan à la publication, et barrière Trivy dans le pipeline.

Limites assumées pour une démonstration : HTTP sans certificat (pas de nom de domaine), un seul broker Kafka, une seule instance PostgreSQL.

## 8. Coûts et suppression

| Ressource facturée | Remarque |
|---|---|
| Plan de contrôle EKS | 0,10 $/h en support standard |
| 2 instances `m7i-flex.large` (3 au maximum) | Poste principal |
| NAT Gateway, Load Balancer, adresses IPv4 publiques | Facturés à l'heure, même sans trafic |
| Volumes EBS, ECR, Secrets Manager | Faible |

Estimer le total avec https://calculator.aws. AWS Budgets envoie un e-mail à 50 % et 80 % de 30 $ de dépense mensuelle, et si la prévision dépasse ce montant. **Un budget prévient, il ne coupe rien.**

Suppression complète :

```bash
./scripts/destroy.sh      # taper "supprimer"
```

Le script supprime d'abord ce que Kubernetes a créé (Load Balancer, disques EBS), puis lance `terraform destroy`, et contrôle ce qui reste avec `./scripts/verify-destroy.sh` : chaque ligne doit indiquer « aucun ». Les clés d'accès de Jenkins sont supprimées avec l'utilisateur IAM. Vérifier le lendemain dans Billing > Cost Explorer.

Pour redéployer : reprendre à l'étape 5.1. Les images ECR ayant été supprimées, relancer aussi Jenkins.

## 9. Tests

| Test | Commande |
|---|---|
| Unitaires | `cd services && npm ci && npm test` |
| Bout en bout | `./tests/smoke.sh <url>` |
| Chart Helm | `helm lint helm/livraison -f helm/livraison/values-aws.yaml` |
| Terraform | `terraform -chdir=terraform validate` (après `init`) |
| Charge | `tests/charge.js` |

## 10. Dépannage

| Symptôme | Vérification |
|---|---|
| Pod `ImagePullBackOff` | Le tag de `values-aws.yaml` existe-t-il dans ECR ? |
| Pod `CreateContainerConfigError` | `kubectl -n livraison describe externalsecret livraison-db` |
| Pod `Pending` | `kubectl -n livraison describe pod <pod>` : capacité ou volume |
| Pas d'adresse publique | `kubectl -n kube-system logs deploy/aws-load-balancer-controller` |
| Commandes bloquées à `pending` | `kubectl -n livraison logs statefulset/kafka` |

## 11. Résultats et captures

Déploiement réalisé le 23 décembre 2026 dans la région `eu-north-1`.

### Application

En local avec Docker Compose, puis sur Amazon EKS derrière le Load Balancer :

![Application en local](docs/captures/01-local.png)
![Application sur AWS](docs/captures/09-application.png)

### Console AWS

Cluster EKS 1.36 actif avec 2 noeuds, 5 dépôts ECR, alerte de budget :

![Cluster EKS](docs/captures/03-eks.png)
![Dépôts ECR](docs/captures/04-ecr.png)
![Budget](docs/captures/05-budget.png)

### Pipeline Jenkins

Les builds 1 et 3 ont publié les images. Le build 3 a été déclenché par un simple `git push`. Les builds 2 et 4 correspondent aux commits de déploiement faits par Jenkins lui-même : il n'y a rien à construire. Le build 2 apparaît en rouge car le pipeline s'arrêtait alors par une erreur volontaire ; depuis le build 4, les étapes sont simplement ignorées.

![Pipeline Jenkins](docs/captures/06-jenkins.png)

### Scan Trivy

Le premier scan a trouvé **5 vulnérabilités critiques** dans l'image Nginx officielle du frontend (brotli et nginx). L'image a été remplacée par Alpine avec le paquet nginx à jour : **0 vulnérabilité critique**. Détail avant et après : [07-trivy.txt](docs/captures/07-trivy.txt).

### Déploiement GitOps

ArgoCD, `Healthy` et `Synced`. État des ressources Kubernetes : [08-pods.txt](docs/captures/08-pods.txt).

![ArgoCD](docs/captures/10-argocd.png)

### Observabilité

![Dashboard Grafana](docs/captures/11-grafana.png)
![Cibles Prometheus](docs/captures/12-prometheus.png)

### Bonus

**Autoscaling.** Test k6 de 4 min 30 avec 200 utilisateurs simultanés au maximum :

| Mesure | Résultat |
|---|---|
| Requêtes | 140 542 (520 par seconde) |
| Erreurs | 0 |
| Latence p95 | 358 ms |
| `api-gateway` | 2 → 5 pods |
| `order-service`, `delivery-service` | 1 → 4 pods |
| `notification-service`, `frontend` | 1 → 3 pods |

Les 2 noeuds ont suffi : le Cluster Autoscaler n'a pas eu besoin d'en ajouter. Relevés toutes les 15 secondes : [13-autoscaling.txt](docs/captures/13-autoscaling.txt).

**Istio + Kiali.** Trafic entre les services, avec les sidecars ([pods 2/2](docs/captures/14-istio.txt)) :

![Graphe Kiali](docs/captures/14-kiali.png)

**Secrets Manager.** Secret synchronisé par External Secrets : [15-secrets.txt](docs/captures/15-secrets.txt).

**Terraform.** 86 ressources créées par `01-infra.sh`.

### Suppression

Le cluster et toutes les ressources du projet ont été supprimés après la démonstration, pour arrêter les coûts. Contrôle final : [16-suppression.txt](docs/captures/16-suppression.txt).

### Rejouer la démonstration

`./scripts/demo.sh` ouvre les accès locaux, enregistre l'état du cluster, lance le test de charge et installe Istio + Kiali.
