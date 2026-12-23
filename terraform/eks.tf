module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 21.31"

  name               = var.project
  kubernetes_version = var.kubernetes_version
  upgrade_policy     = { support_type = "STANDARD" } # jamais de support étendu payant

  vpc_id     = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnets

  endpoint_public_access       = true
  endpoint_public_access_cidrs = var.admin_cidrs

  # L'identité qui lance Terraform devient administratrice du cluster
  enable_cluster_creator_admin_permissions = true

  # EKS chiffre déjà les secrets avec une clé AWS ; pas de clé KMS ni de logs payants
  create_kms_key              = false
  encryption_config           = null
  enabled_log_types           = []
  create_cloudwatch_log_group = false

  addons = merge({
    coredns                = {}
    kube-proxy             = {}
    metrics-server         = {} # nécessaire au HorizontalPodAutoscaler
    vpc-cni                = { before_compute = true }
    eks-pod-identity-agent = { before_compute = true }
    aws-ebs-csi-driver = {
      pod_identity_association = [{
        role_arn        = module.ebs_csi_identity.iam_role_arn
        service_account = "ebs-csi-controller-sa"
      }]
    }
    }, var.enable_cloudwatch ? {
    amazon-cloudwatch-observability = {
      pod_identity_association = [{
        role_arn        = module.cloudwatch_identity[0].iam_role_arn
        service_account = "cloudwatch-agent"
      }]
    }
  } : {})

  eks_managed_node_groups = {
    principal = {
      ami_type       = "AL2023_x86_64_STANDARD"
      instance_types = var.node_instance_types
      min_size       = 1
      desired_size   = var.node_desired
      max_size       = var.node_max
    }
  }

  # Webhook d'injection des sidecars Istio (bonus)
  node_security_group_additional_rules = {
    istio_webhook = {
      description                   = "API Kubernetes vers istiod"
      protocol                      = "tcp"
      from_port                     = 15017
      to_port                       = 15017
      type                          = "ingress"
      source_cluster_security_group = true
    }
  }
}
