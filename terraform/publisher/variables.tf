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

variable "r2_public_bucket" {
  description = "R2 bucket for events.json (public, served as a static file)"
  type        = string
}

variable "r2_private_bucket" {
  description = "R2 bucket for invites.json (private, read only by the invite endpoint)"
  type        = string
}

variable "r2_secret_name" {
  description = "Secrets Manager secret holding the R2 credentials as JSON {account_id, access_key_id, secret_access_key}. Terraform creates it empty; its value is set by hand (docs/cloudflare-runbook.md) so it never enters state."
  type        = string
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
