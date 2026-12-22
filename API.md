# DEV-HIRE API conventions

Base path: `/api`. Request and response bodies use JSON. IDs use MongoDB ObjectId strings. Dates use ISO 8601 UTC.

- Successful list responses: `{ "data": [...], "count": 2 }`.
- Successful single resources: `{ "data": { ... } }`.
- Errors: `{ "error": { "code": "NOT_FOUND", "message": "..." } }` with an appropriate HTTP status.
- List query values are bounded. `GET /api/jobs` accepts `q`, `location`, `workplace`, `employmentType`, `minSalary`, `minExperience`, `postedWithin` (1, 7, or 30 days), `page`, and `limit` (maximum 20). It returns `data`, `count`, `page`, `limit`, and `pages`.
- Job mutations require an authenticated session and enforce server-side ownership. Only draft jobs can be deleted; published jobs can be paused or closed.
- Roles: `USER` and `ADMIN` are account roles. HIRER is a capability after a successful job post.

Implemented: `GET /api/health`, filtered/paginated `GET /api/jobs`, `GET /api/jobs/mine`, `POST /api/jobs`, `PATCH /api/jobs/:id`, `DELETE /api/jobs/:id`, `GET /api/auth/me`, `GET /api/auth/google`, `GET /api/auth/google/callback`, `POST /api/auth/logout`, and `PATCH /api/profile`. Creating a job sets the `isHirer` capability. Google routes require configured OAuth credentials.
