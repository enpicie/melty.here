# The hourly republish: the same publish the stream triggers, on a timer, so the site heals
# itself within the hour from anything the stream path misses (a batch dropped after its
# retries during an R2 or Cloudflare outage, a replaced stream, a revoked-then-fixed token).
# Costs well under a cent a month: 720 short runs, a scan of a small table, two R2 writes.
resource "aws_cloudwatch_event_rule" "hourly_publish" {
  name                = "${local.function_name}-hourly"
  description         = "Republishes melty.here's events.json every hour"
  schedule_expression = var.republish_schedule

  tags = {
    Project     = var.app_name
    Environment = var.deployment_env
  }
}

resource "aws_cloudwatch_event_target" "hourly_publish" {
  rule = aws_cloudwatch_event_rule.hourly_publish.name
  arn  = aws_lambda_function.publisher.arn
  # The handler reads this to log why it ran.
  input = jsonencode({ source = "schedule" })
}

resource "aws_lambda_permission" "hourly_publish" {
  statement_id  = "AllowHourlyRepublish"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.publisher.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.hourly_publish.arn
}
