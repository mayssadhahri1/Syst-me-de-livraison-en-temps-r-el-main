variable "region" {
  type        = string
  default     = "eu-north-1"
  description = "Région AWS"
}

variable "project" {
  type        = string
  default     = "livraison"
  description = "Préfixe de toutes les ressources"
}

variable "budget_email" {
  type        = string
  description = "Adresse qui reçoit les alertes AWS Budgets"
}

variable "budget_usd" {
  type        = number
  default     = 30
  description = "Budget mensuel en dollars"
}

variable "kubernetes_version" {
  type        = string
  default     = "1.36"
  description = "Version EKS (rester en support standard : le support étendu est facturé plus cher)"
}

variable "node_instance_types" {
  type        = list(string)
  default     = ["m7i-flex.large"]
  description = "2 vCPU / 8 Go. Type accepté par le Free Plan AWS (comptes créés après le 15/07/2025)"
}

variable "node_desired" {
  type    = number
  default = 2
}

variable "node_max" {
  type        = number
  default     = 3
  description = "Limite haute du Cluster Autoscaler (maîtrise des coûts)"
}

variable "admin_cidrs" {
  type        = list(string)
  default     = ["0.0.0.0/0"]
  description = "Adresses IP autorisées à joindre l'API Kubernetes (l'accès exige toujours une identité IAM)"
}

variable "enable_rds" {
  type        = bool
  default     = false
  description = "Optionnel : PostgreSQL managé (Amazon RDS) au lieu du StatefulSet"
}

variable "enable_cloudwatch" {
  type        = bool
  default     = false
  description = "Optionnel : logs des conteneurs et Container Insights dans CloudWatch"
}
