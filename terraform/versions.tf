terraform {
  required_version = ">= 1.6"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.59" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
  # État local par défaut (ignoré par Git car il contient des secrets).
  # En équipe, utiliser un bucket S3 :
  # backend "s3" {
  #   bucket       = "mon-bucket-tfstate"
  #   key          = "livraison/terraform.tfstate"
  #   region       = "eu-north-1"
  #   encrypt      = true
  #   use_lockfile = true
  # }
}

provider "aws" {
  region = var.region
  default_tags {
    tags = { Project = var.project, ManagedBy = "terraform" }
  }
}
