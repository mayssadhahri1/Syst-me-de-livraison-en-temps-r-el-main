# Un rôle IAM par composant (EKS Pod Identity), limité à ce dont il a besoin.

module "ebs_csi_identity" {
  source  = "terraform-aws-modules/eks-pod-identity/aws"
  version = "~> 2.12"

  name                      = "${var.project}-ebs-csi"
  attach_aws_ebs_csi_policy = true
}

module "cloudwatch_identity" {
  count   = var.enable_cloudwatch ? 1 : 0
  source  = "terraform-aws-modules/eks-pod-identity/aws"
  version = "~> 2.12"

  name                                       = "${var.project}-cloudwatch"
  attach_aws_cloudwatch_observability_policy = true
}

module "lb_controller_identity" {
  source  = "terraform-aws-modules/eks-pod-identity/aws"
  version = "~> 2.12"

  name                            = "${var.project}-lb-controller"
  attach_aws_lb_controller_policy = true
  associations = {
    main = {
      cluster_name    = module.eks.cluster_name
      namespace       = "kube-system"
      service_account = "aws-load-balancer-controller"
    }
  }
}

module "cluster_autoscaler_identity" {
  source  = "terraform-aws-modules/eks-pod-identity/aws"
  version = "~> 2.12"

  name                             = "${var.project}-cluster-autoscaler"
  attach_cluster_autoscaler_policy = true
  cluster_autoscaler_cluster_names = [module.eks.cluster_name]
  associations = {
    main = {
      cluster_name    = module.eks.cluster_name
      namespace       = "kube-system"
      service_account = "cluster-autoscaler"
    }
  }
}

module "external_secrets_identity" {
  source  = "terraform-aws-modules/eks-pod-identity/aws"
  version = "~> 2.12"

  name                                  = "${var.project}-external-secrets"
  attach_external_secrets_policy        = true
  external_secrets_secrets_manager_arns = [aws_secretsmanager_secret.app.arn] # ce secret et aucun autre
  external_secrets_create_permission    = false
  associations = {
    main = {
      cluster_name    = module.eks.cluster_name
      namespace       = "external-secrets"
      service_account = "external-secrets"
    }
  }
}

# ---- Jenkins : uniquement pousser des images dans les dépôts ECR du projet ----

data "aws_iam_policy_document" "ecr_push" {
  statement {
    sid       = "Connexion"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"] # cette action n'accepte pas de ressource précise
  }
  statement {
    sid = "Push"
    actions = [
      "ecr:BatchCheckLayerAvailability", "ecr:InitiateLayerUpload", "ecr:UploadLayerPart",
      "ecr:CompleteLayerUpload", "ecr:PutImage", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer",
    ]
    resources = [for r in aws_ecr_repository.app : r.arn]
  }
}

# La clé d'accès se crée dans la console AWS : elle n'apparaît ainsi ni dans Git ni dans l'état Terraform.
resource "aws_iam_user" "jenkins" {
  name          = "${var.project}-jenkins-ci"
  force_destroy = true
}

resource "aws_iam_user_policy" "jenkins" {
  name   = "ecr-push"
  user   = aws_iam_user.jenkins.name
  policy = data.aws_iam_policy_document.ecr_push.json
}
