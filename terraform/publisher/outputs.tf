output "function_name" {
  description = "The publisher Lambda: invoke it by hand with {\"dryRun\": true} to check, {} to publish now"
  value       = aws_lambda_function.publisher.function_name
}

output "r2_secret_name" {
  description = "The secret to put the R2 credentials in (docs/cloudflare-runbook.md)"
  value       = aws_secretsmanager_secret.r2.name
}

output "events_stream_arn" {
  description = "teatime's stream the publisher listens to"
  value       = data.aws_dynamodb_table.events.stream_arn
}
