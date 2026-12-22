# DEV-HIRE

DEV-HIRE is a MERN job portal with a React client, Express API, MongoDB models, and separate candidate, hirer, and administrator workflows. The production site is deployed on Vercel and connected to MongoDB Atlas.

![Current homepage](homepage-screenshot.jpg)

![Foundation CI passing](foundation-ci.jpg)

## Local setup

1. Run `npm install`, `npm --prefix client install`, and `npm --prefix server install`.
2. Copy `server/.env.example` to `server/.env` and configure MongoDB.
3. Run `npm --prefix server run db:setup` to create collections and indexes. Run `npm --prefix server run db:seed` for optional local demo jobs.
4. Run `npm run dev` and open `http://localhost:5173`.

## Status

The foundation, identity, job discovery/posting, application, and admin milestones are implemented. The production API and Atlas readiness endpoint have been verified. Google sign-in, profile access, session persistence after reload, and logout passed in production after enabling Express proxy trust for Vercel's secure session cookies. The Google OAuth client is still in testing mode, so only configured test users can sign in. Candidate applications support resume/cover note submission, withdrawal, owner-only review, status changes, status history, and recipient notifications. The separate admin panel supports account management, moderation, reports, and audit history. Role authorization and the OAuth-to-admin journey have automated coverage; targeted accessibility, responsive, security, and performance hardening is complete. Operations documentation covers health checks, logs, backups, monitoring setup, and rollback. The latest production API check found three identical published DevOps records under one hirer. The new duplicate guard blocks further matching posts, but those existing records remain live until their applications and the keeper record can be reviewed. Staging and account-level alert/backup configuration also remain open. See [API.md](API.md), the [operations runbook](docs/OPERATIONS.md), and the [production QA route audit](docs/PRODUCTION-QA.md).

## Google OAuth setup

The DEV-HIRE Google Cloud project has a web client with the local callback `http://localhost:5000/api/auth/google/callback` and production callback `https://dev-hire-woad.vercel.app/api/auth/google/callback`. Local credentials belong in ignored `server/.env`; production values are configured in Vercel. The server stores sessions in MongoDB and trusts Vercel's HTTPS proxy in production so secure OAuth state cookies are emitted. Production sign-in, profile access, reload persistence, and logout were smoke checked. Other developers need their own OAuth credentials and must be added as Google test users while the app is in testing mode.

By default, a first successful Google sign-in creates a USER account and profile. A verified email on the server-side `ADMIN_EMAILS` allowlist receives the ADMIN role. Profile edits use the signed-in session.

Run `npm --prefix server test` against a local MongoDB service to check account creation, verified email requirements, suspended account refusal, email collision protection, direct admin API denial, the OAuth-to-job-to-application-to-admin journey, duplicate job posting protections, and API security headers. Journey tests use a deterministic local Google strategy and temporary MongoDB databases; they do not contact Google. Test databases are removed afterward. The [50-case posting edge-case audit](docs/EDGE-CASE-AUDIT.md) records each case and its expected result.

See [PRD.md](PRD.md), [ERD.md](ERD.md), and [milestones.html](milestones.html) for the product and release roadmap. Production deployment and Google sign-in are live; staging, encrypted storage for all secret variables, monitoring/backup setup, and rollback verification remain.

The [implementation report](DEV-HIRE-Implementation-Report.docx) records the build steps, code examples, screenshots, verification evidence, and remaining work.

## Administrator bootstrap

Set `ADMIN_EMAILS` in `server/.env` to one or more comma-separated, verified Google account email addresses. On Google sign-in, a configured address is assigned the ADMIN account role. Admin APIs enforce that role on the server. Admins can manage other accounts, moderate jobs, resolve reports, and inspect audit records. An administrator cannot change their own role or account status through the panel. Never place admin credentials or secrets in the client.
