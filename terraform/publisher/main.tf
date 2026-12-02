# The publisher: teatime's table -> events.json and invites.json in one private Cloudflare R2
# bucket (the site's Worker serves events.json from it, never invites.json), on every
# change to the table (its DynamoDB stream) and on demand. Code: publisher/ (esbuild bundle).

data "aws_s3_bucket" "lambda_bucket" {
  bucket = var.bucket_name
}

# Uploaded by enpicie/gh-action-workflow-upload-lambda-zip in workflow-deploy-publisher.yml:
# s3://<bucket>/<app_name>/<app_name>-latest.zip, containing index.mjs at the root.
data "aws_s3_object" "lambda_zip_latest" {
  bucket = var.bucket_name
  key    = "${var.app_name}/${var.app_name}-latest.zip"
}

# teatime's table, created by teatime. Read here only for its ARN and its stream's ARN.
data "aws_dynamodb_table" "events" {
  name = var.events_table_name
}

locals {
  function_name = "${var.app_name}-${var.deployment_env}"
}

resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${local.function_name}"
  retention_in_days = var.log_retention_days

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}

resource "aws_lambda_function" "publisher" {
  function_name = local.function_name
  description   = "Publishes teatime events to Cloudflare R2 for melty.here on every table change"
  s3_bucket     = data.aws_s3_bucket.lambda_bucket.id
  s3_key        = data.aws_s3_object.lambda_zip_latest.key
  handler       = "index.handler"
  runtime       = "nodejs${var.node_runtime}.x"
  architectures = [var.architecture]
  memory_size   = 256
  timeout       = 30
  role          = aws_iam_role.lambda_exec_role.arn

  environment {
    variables = {
      TABLE_NAME        = var.events_table_name
      TABLE_REGION      = var.aws_region
      R2_SECRET_ID      = aws_secretsmanager_secret.r2.arn
      R2_BUCKET         = var.r2_bucket
    }
  }

  # Ensures Lambda updates only if the zip file changes
  source_code_hash = data.aws_s3_object.lambda_zip_latest.etag

  depends_on = [aws_cloudwatch_log_group.lambda]

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}

# The trigger: every batch of stream records invokes the publisher once. KEYS_ONLY records
# carry no data and the publisher rescans the table, so the batch's contents don't matter;
# the short window folds a burst of edits into one run. Starting at LATEST: whatever the
# table holds now is published by the first run, or by hand.
resource "aws_lambda_event_source_mapping" "events_stream" {
  event_source_arn                   = data.aws_dynamodb_table.events.stream_arn
  function_name                      = aws_lambda_function.publisher.arn
  starting_position                  = "LATEST"
  batch_size                         = 100
  maximum_batching_window_in_seconds = 5
  maximum_retry_attempts             = var.stream_retry_attempts
  bisect_batch_on_function_error     = false

  depends_on = [aws_iam_role_policy.lambda_policy]
}
