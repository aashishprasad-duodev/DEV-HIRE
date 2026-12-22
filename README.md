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

The foundation, identity, and job discovery/posting milestones are complete. Google OAuth was verified locally with sign-in, default USER/profile creation, session persistence, profile save, and logout. The OAuth client remains in Google's testing mode, so only configured test users can sign in. Candidate job details and applications are now implemented, including resume/cover note submission, candidate withdrawal, owner-only applicant review, status changes, and status history. The dedicated Applied Job Status search/filter work and the admin panel remain. Database setup and seed scripts require a running MongoDB instance. See [API.md](API.md) for conventions.

## Google OAuth setup

The local DEV-HIRE Google Cloud project has a web client with `http://localhost:5000/api/auth/google/callback` as its authorized redirect URI. Put its client ID and secret in `server/.env`; set a long random `SESSION_SECRET`. The server stores sessions in MongoDB. Restart the server after setting environment values. The local `.env` is ignored by Git and must never be committed. Other developers need their own OAuth credentials and must be added as Google test users while the app is in testing mode.

After configuration, a first successful Google sign-in creates a USER account and profile. Profile edits use the signed-in session. No administrator account is created by sign-in.

Run `npm --prefix server test` against a local MongoDB service to check account creation, verified email requirements, suspended account refusal, and email collision protection. Tests use a temporary database and remove it afterward.

See [PRD.md](PRD.md), [ERD.md](ERD.md), and [milestones.html](milestones.html) for the intended product and roadmap. The foundation milestone is complete; later milestones remain in progress.

The [implementation report](DEV-HIRE-Implementation-Report.docx) records the build steps, code examples, screenshots, verification evidence, and remaining work.
