# Captures à réaliser

Enregistrer chaque image dans ce dossier avec le nom indiqué, puis les ajouter à Git. Masquer le numéro de compte AWS et toute clé.

| Fichier | Contenu | Où |
|---|---|---|
| `01-local.png` | Application en local avec des livraisons en cours | http://localhost:8080 |
| `02-terraform.png` | Fin de `terraform apply` | Terminal |
| `03-eks.png` | Cluster actif et ses noeuds | Console AWS > EKS |
| `04-ecr.png` | Les 5 dépôts et un tag d'image | Console AWS > ECR |
| `05-budget.png` | Alerte de budget | Console AWS > Billing > Budgets |
| `06-jenkins.png` | Pipeline entièrement vert | http://localhost:8081 |
| `07-trivy.png` | Rapport Trivy archivé | Jenkins > build > Artifacts |
| `08-pods.png` | `kubectl -n livraison get pods,svc,ingress,hpa` | Terminal |
| `09-application.png` | Application avec l'adresse du Load Balancer visible | Navigateur |
| `10-argocd.png` | Application « Synced » et « Healthy » | https://localhost:8443 |
| `11-grafana.png` | Dashboard « Livraison en temps réel » avec du trafic | http://localhost:3001 |
| `12-prometheus.png` | Targets « UP » | http://localhost:9090/targets |
| `13-autoscaling.png` | HPA pendant le test de charge | Terminal |
| `14-kiali.png` | Graphe du trafic (bonus) | http://localhost:20001/kiali |
| `15-secrets.png` | `kubectl -n livraison get externalsecret` (bonus) | Terminal |
| `16-suppression.png` | Fin de `destroy.sh`, listes vides | Terminal |
