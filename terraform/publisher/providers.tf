terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.36.0"
    }
  }
  # Configured at init by enpicie/gh-action-workflow-terraform-run
  # (bucket <account-id>-terraform-state, key from the workflow's state_key).
  backend "s3" {}
}

provider "aws" {
  region = var.aws_region
}
