# DEV-HIRE API conventions

Base path: `/api`. Request and response bodies use JSON. IDs use MongoDB ObjectId strings. Dates use ISO 8601 UTC.

- Successful list responses: `{ "data": [...], "count": 2 }`.
- Successful single resources: `{ "data": { ... } }`.
- Errors: `{ "error": { "code": "NOT_FOUND", "message": "..." } }` with an appropriate HTTP status.
- List query values are validated and bounded. Jobs are paginated in a later milestone.
- Mutations will require an authenticated session and server-side ownership or role checks. Do not expose draft mutation routes before that foundation exists.
- Roles: `USER` and `ADMIN` are account roles. HIRER is a capability after a successful job post.

Implemented: `GET /api/health`, `GET /api/jobs?q=`, `GET /api/auth/me`, `GET /api/auth/google`, `GET /api/auth/google/callback`, `POST /api/auth/logout`, and `PATCH /api/profile`. Google routes require configured OAuth credentials; profile editing requires a signed-in session.
