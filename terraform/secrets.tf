resource "random_password" "app" {
  for_each = toset(["db", "grafana"])
  length   = 28
  special  = false
}

# Lu dans le cluster par External Secrets Operator.
resource "aws_secretsmanager_secret" "app" {
  name                    = "${var.project}/app"
  recovery_window_in_days = 0 # suppression immédiate avec terraform destroy
}

resource "aws_secretsmanager_secret_version" "app" {
  secret_id = aws_secretsmanager_secret.app.id
  secret_string = jsonencode({
    db_username      = "livraison"
    db_password      = random_password.app["db"].result
    grafana_user     = "admin"
    grafana_password = random_password.app["grafana"].result
  })
}
