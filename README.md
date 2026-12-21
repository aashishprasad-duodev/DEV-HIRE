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

The foundation milestone is complete and identity work is in progress. Google OAuth needs client credentials and a live callback test. Job/application workflows and the admin panel are not complete. Database setup and seed scripts require a running MongoDB instance. See [API.md](API.md) for conventions.

## Google OAuth setup

Create a Google OAuth web client and add `http://localhost:5000/api/auth/google/callback` as an authorized redirect URI. Put its client ID and secret in `server/.env`; set a long random `SESSION_SECRET`. The server stores sessions in MongoDB. Restart the server after setting environment values. Without credentials, the UI clearly shows that sign-in is pending configuration.

After configuration, a first successful Google sign-in creates a USER account and profile. Profile edits use the signed-in session. No administrator account is created by sign-in.

Run `npm --prefix server test` against a local MongoDB service to check account creation, verified email requirements, suspended account refusal, and email collision protection. Tests use a temporary database and remove it afterward.

See [PRD.md](PRD.md), [ERD.md](ERD.md), and [milestones.html](milestones.html) for the intended product and roadmap. The foundation milestone is complete; later milestones remain in progress.

The [implementation report](DEV-HIRE-Implementation-Report.docx) records the build steps, code examples, screenshots, test evidence, and remaining OAuth verification.
