# Optionnel (enable_rds = true) : PostgreSQL managé à la place du StatefulSet.

resource "aws_db_subnet_group" "app" {
  count      = var.enable_rds ? 1 : 0
  name       = var.project
  subnet_ids = module.vpc.private_subnets
}

resource "aws_security_group" "rds" {
  count       = var.enable_rds ? 1 : 0
  name        = "${var.project}-rds"
  description = "PostgreSQL accessible uniquement depuis les noeuds EKS"
  vpc_id      = module.vpc.vpc_id
}

resource "aws_vpc_security_group_ingress_rule" "rds" {
  count                        = var.enable_rds ? 1 : 0
  security_group_id            = aws_security_group.rds[0].id
  referenced_security_group_id = module.eks.node_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}

resource "aws_db_instance" "app" {
  count                  = var.enable_rds ? 1 : 0
  identifier             = var.project
  engine                 = "postgres"
  engine_version         = "17"
  instance_class         = "db.t4g.micro"
  allocated_storage      = 20
  storage_type           = "gp3"
  storage_encrypted      = true
  db_name                = "livraison"
  username               = "livraison"
  password               = random_password.app["db"].result
  db_subnet_group_name   = aws_db_subnet_group.app[0].name
  vpc_security_group_ids = [aws_security_group.rds[0].id]
  publicly_accessible    = false
  skip_final_snapshot    = true # environnement de démonstration
}
