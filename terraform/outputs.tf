data "aws_caller_identity" "current" {}

output "region" { value = var.region }
output "cluster_name" { value = module.eks.cluster_name }
output "vpc_id" { value = module.vpc.vpc_id }
output "registry" {
  description = "Préfixe des images dans Amazon ECR"
  value       = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.region}.amazonaws.com/${var.project}"
}
output "jenkins_iam_user" { value = aws_iam_user.jenkins.name }
output "rds_endpoint" { value = var.enable_rds ? aws_db_instance.app[0].address : "" }
