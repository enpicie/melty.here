# The R2 credentials, as JSON {account_id, access_key_id, secret_access_key}: an R2 API token
# with Object Read & Write on the two buckets only. Created empty here; the value is put in
# by hand (docs/cloudflare-runbook.md), so it never passes through Terraform state or CI.
# Until it has one, stream runs fail and are skipped after the retries; nothing is lost.
resource "aws_secretsmanager_secret" "r2" {
  name        = var.r2_secret_name
  description = "Cloudflare R2 credentials for the melty.here publisher (JSON: account_id, access_key_id, secret_access_key)"

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}
