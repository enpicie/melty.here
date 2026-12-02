# The R2 credentials the publisher writes with, as JSON {account_id, access_key_id,
# secret_access_key}. Set on every release from the R2_API_TOKEN and R2_ACCOUNT_ID repo
# secrets (the workflow derives the S3 keys from the token: scripts/r2-credentials.ts), the
# way teatime and adomi-san-bot set their start.gg token.
resource "aws_secretsmanager_secret" "r2" {
  name        = var.r2_secret_name
  description = "Cloudflare R2 credentials for the melty.here publisher (JSON: account_id, access_key_id, secret_access_key)"

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}

resource "aws_secretsmanager_secret_version" "r2" {
  secret_id     = aws_secretsmanager_secret.r2.id
  secret_string = base64decode(var.r2_credentials)
}
