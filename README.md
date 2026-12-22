# DEV-HIRE

DEV-HIRE is a MERN job portal in development. The current build contains a React homepage, job discovery UI, an Express API, MongoDB models, and the product/design documentation.

![Current homepage](homepage-screenshot.jpg)

![Foundation CI passing](foundation-ci.jpg)

## Local setup

1. Run `npm install`, `npm --prefix client install`, and `npm --prefix server install`.
2. Copy `server/.env.example` to `server/.env` and configure MongoDB.
3. Run `npm --prefix server run db:setup` to create collections and indexes. Run `npm --prefix server run db:seed` for optional local demo jobs.
4. Run `npm run dev` and open `http://localhost:5173`.

## Status

The foundation, identity, job discovery/posting, application, and admin milestones are implemented. Google OAuth was verified locally with sign-in, default USER/profile creation, session persistence, profile save, and logout. The OAuth client remains in Google's testing mode, so only configured test users can sign in. Candidate job details and applications include resume/cover note submission, candidate withdrawal, owner-only applicant review, status changes, status history, and recipient notifications. The separate admin panel supports user and role management, job moderation, reports, and audit history. Role authorization and the OAuth-to-admin journey have automated coverage; targeted accessibility/responsive/security/performance hardening is complete. Operations documentation covers JSON error/request logs, health checks, deployment, MongoDB backup/restore, monitoring configuration, rollback, and Vercel project settings. A Vercel serverless adapter is prepared; no staging deployment exists yet. Production hosting, alert delivery, and managed backups still require setup in the selected hosting accounts. Database setup and seed scripts require a running MongoDB instance. See [API.md](API.md) and the [operations runbook](docs/OPERATIONS.md).

## Google OAuth setup

The local DEV-HIRE Google Cloud project has a web client with `http://localhost:5000/api/auth/google/callback` as its authorized redirect URI. Put its client ID and secret in `server/.env`; set a long random `SESSION_SECRET`. The server stores sessions in MongoDB. Restart the server after setting environment values. The local `.env` is ignored by Git and must never be committed. Other developers need their own OAuth credentials and must be added as Google test users while the app is in testing mode.

After configuration, a first successful Google sign-in creates a USER account and profile. Profile edits use the signed-in session. No administrator account is created by sign-in.

Run `npm --prefix server test` against a local MongoDB service to check account creation, verified email requirements, suspended account refusal, email collision protection, direct admin API denial, the OAuth-to-job-to-application-to-admin journey, and API security headers. Journey tests use a deterministic local Google strategy and temporary MongoDB databases; they do not contact Google. Test databases are removed afterward.

See [PRD.md](PRD.md), [ERD.md](ERD.md), and [milestones.html](milestones.html) for the intended product and roadmap. Milestone 7 launch remains.

The [implementation report](DEV-HIRE-Implementation-Report.docx) records the build steps, code examples, screenshots, verification evidence, and remaining work.

## Administrator bootstrap

Set `ADMIN_EMAILS` in `server/.env` to one or more comma-separated, verified Google account email addresses. On Google sign-in, a configured address is assigned the ADMIN account role. Admin APIs enforce that role on the server. Admins can manage other accounts, moderate jobs, resolve reports, and inspect audit records. An administrator cannot change their own role or account status through the panel. Never place admin credentials or secrets in the client.
