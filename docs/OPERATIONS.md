# DEV-HIRE operations runbook

This runbook covers the current Express and MongoDB application. Production hosting, alert delivery, and managed database backups must be configured in the chosen hosting accounts before launch; these repository changes provide health signals and safe operating steps.

## Deploy

1. Provision a Node.js 22 runtime and a managed MongoDB database with TLS, automated snapshots, and point-in-time recovery where available. Restrict database network access to the API runtime.
2. Configure the API environment from `server/.env.example`: `NODE_ENV=production`, `PORT`, `MONGODB_URI`, `CLIENT_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, a unique random `SESSION_SECRET`, and the verified `ADMIN_EMAILS` allowlist. Store values in the host's encrypted secret manager, never in Git or a client build variable.
3. Set the production Google OAuth origin and callback URI to the deployed HTTPS domains. Confirm the consent screen's publishing and test-user settings before opening access.
4. Install locked dependencies with `npm ci`, `npm ci --prefix server`, and `npm ci --prefix client`; build the client with `npm run build`. Serve `client/dist` from a static host and run the API with `npm --prefix server start`.
5. Configure the public API URL in the client build as `VITE_API_URL`, enable credentialed CORS only for the deployed client origin, and use HTTPS for both services.
6. Configure the platform health check to call `/api/health/ready` and use `/api/health/live` for process liveness. Keep the previous release artifact available until smoke checks pass.
7. Sign in with an approved test account. Verify job search, profile session, application status, and an admin-only route with both authorized and ordinary accounts. Review the smoke-test steps in the deployment checklist before public release.

## Logs and error monitoring

The API writes one JSON record per request to stdout/stderr, including a generated `requestId`, method, URL path without query parameters, status, and duration. Unhandled request errors include the request ID and error summary; stack traces are emitted only outside production. Responses include `X-Request-Id`, which support can use to find the matching host log. Do not log request bodies, OAuth query strings, cookies, or secrets.

Connect the production platform's log drain to the team's log/alert service. Create alerts for repeated `request_error` or `database_startup_failed` records, sustained HTTP 5xx responses, and failed readiness checks. The current implementation does not send logs to a hosted error-monitoring vendor by itself; configure and verify the log drain and notification target in the hosting account.

## Backups and restore

Use the managed MongoDB provider's automated encrypted snapshots and point-in-time recovery in production. Set a documented retention window and owner, restrict restore privileges, and perform a restore drill before launch and on a regular schedule. Keep backup credentials separate from application credentials. Never place a production dump in this repository.

For local/manual backups, with MongoDB Database Tools installed and `MONGODB_URI` set in the current shell:

```sh
mongodump --uri "$MONGODB_URI" --archive=dev-hire.archive.gz --gzip
mongorestore --uri "$RESTORE_MONGODB_URI" --archive=dev-hire.archive.gz --gzip --drop
```

Restore into an isolated database first, verify collections and indexes with `npm --prefix server run db:setup`, and run the smoke checks before directing traffic to it. Protect the archive as sensitive data because it contains personal profile and application records.

## Incident and rollback

For elevated errors, check readiness, database connectivity, the host's recent JSON logs, and the correlated `X-Request-Id`. If a release is unhealthy, route traffic to the last known-good API and client artifacts, then verify readiness and sign-in. Preserve the failing release logs for diagnosis. If data corruption is suspected, stop writes, restore the latest verified backup into an isolated database, validate it, then switch the connection only after the restore has been reviewed.

## Pre-launch checklist

- [ ] Production OAuth URLs and consent-screen access verified.
- [ ] Secrets stored in the host secret manager and absent from client artifacts.
- [ ] HTTPS, CORS origin, and session cookie settings checked for production.
- [ ] Liveness/readiness health checks configured.
- [ ] JSON logs delivered to an alerting destination; 5xx and readiness alerts exercised.
- [ ] Automated database backup retention and restore drill recorded.
- [ ] Smoke tests pass and prior release artifacts are available for rollback.
