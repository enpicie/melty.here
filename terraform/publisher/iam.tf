# The LambdaExecutionRole-* prefix is required: the deploy roles in aws-tf-iam-roles
# (policy-lambda.tf) may only create, change and pass roles with that prefix.
resource "aws_iam_role" "lambda_exec_role" {
  name = "LambdaExecutionRole-${local.function_name}"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}

# Read-only on teatime's data: Scan the table and read its stream, nothing else. Reads its
# own secret, writes its own logs. Writing goes to R2 with the secret's credentials, outside AWS.
resource "aws_iam_role_policy" "lambda_policy" {
  name = "${local.function_name}-policy"
  role = aws_iam_role.lambda_exec_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ScanEventsTable"
        Effect   = "Allow"
        Action   = "dynamodb:Scan"
        Resource = data.aws_dynamodb_table.events.arn
      },
      {
        Sid      = "ReadEventsStream"
        Effect   = "Allow"
        Action   = ["dynamodb:DescribeStream", "dynamodb:GetRecords", "dynamodb:GetShardIterator"]
        Resource = data.aws_dynamodb_table.events.stream_arn
      },
      {
        Sid      = "ListStreams"
        Effect   = "Allow"
        Action   = "dynamodb:ListStreams"
        Resource = "*"
      },
      {
        Sid      = "ReadR2Secret"
        Effect   = "Allow"
        Action   = "secretsmanager:GetSecretValue"
        Resource = aws_secretsmanager_secret.r2.arn
      },
      {
        Sid      = "WriteOwnLogs"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.lambda.arn}:*"
      }
    ]
  })
}
