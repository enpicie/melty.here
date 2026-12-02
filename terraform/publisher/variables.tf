# Passed in by .github/workflows/workflow-deploy-publisher.yml from .github/deployment.env.

variable "app_name" {
  description = "Name of this Lambda and its artifacts: <APP_NAME>-publisher"
  type        = string
}

variable "deployment_env" {
  description = "Deployment environment (prod)"
  type        = string
}

variable "aws_region" {
  description = "AWS region to deploy into"
  type        = string
}

variable "bucket_name" {
  description = "S3 bucket holding the Lambda zip (the org's prod artifact bucket)"
  type        = string
}

variable "node_runtime" {
  description = "Node.js major version for the Lambda runtime (e.g. 22)"
  type        = string
}

variable "architecture" {
  description = "Lambda architecture (x86_64 or arm64)"
  type        = string
}

variable "events_table_name" {
  description = "teatime's table, whose stream triggers a publish (teatime creates and writes it)"
  type        = string
}

variable "r2_bucket" {
  description = "The private R2 bucket for events.json and invites.json (the site's Worker serves events.json from it; invites.json only to the invite endpoint)"
  type        = string
}

variable "r2_secret_name" {
  description = "Secrets Manager secret holding the R2 credentials as JSON {account_id, access_key_id, secret_access_key}"
  type        = string
}

variable "r2_credentials" {
  description = "The R2 credentials JSON, base64-encoded, derived from the R2_API_TOKEN repo secret by the deploy workflow (scripts/r2-credentials.ts)"
  type        = string
  sensitive   = true

  validation {
    condition     = can(jsondecode(base64decode(var.r2_credentials)).access_key_id) && can(jsondecode(base64decode(var.r2_credentials)).secret_access_key) && can(jsondecode(base64decode(var.r2_credentials)).account_id)
    error_message = "r2_credentials must be base64 of JSON with account_id, access_key_id and secret_access_key (the deploy workflow derives it from R2_API_TOKEN)."
  }
}

variable "stream_retry_attempts" {
  description = "Times a failed batch is retried before it is skipped. Skipping loses nothing: every run republishes the whole table."
  type        = number
  default     = 2
}

variable "log_retention_days" {
  description = "CloudWatch log retention for the publisher"
  type        = number
  default     = 30
}

variable "republish_schedule" {
  description = "How often the publisher republishes on its own, besides every table change (an EventBridge schedule expression)"
  type        = string
  default     = "rate(1 hour)"
}
