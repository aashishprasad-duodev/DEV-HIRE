# DEV-HIRE API conventions

Base path: `/api`. Request and response bodies use JSON. IDs use MongoDB ObjectId strings. Dates use ISO 8601 UTC.

- Successful list responses: `{ "data": [...], "count": 2 }`.
- Successful single resources: `{ "data": { ... } }`.
- Errors: `{ "error": { "code": "NOT_FOUND", "message": "..." } }` with an appropriate HTTP status.
- List query values are bounded. `GET /api/jobs` accepts `q`, `location`, `workplace`, `employmentType`, `minSalary`, `minExperience`, `postedWithin` (1, 7, or 30 days), `page`, and `limit` (maximum 20). It returns `data`, `count`, `page`, `limit`, and `pages`.
- Job mutations require an authenticated session and enforce server-side ownership. Only draft jobs can be deleted; published jobs can be paused or closed.
- Roles: `USER` and `ADMIN` are account roles. HIRER is a capability after a successful job post.

Implemented: `GET /api/health`, filtered/paginated `GET /api/jobs`, published `GET /api/jobs/:id`, `GET /api/jobs/mine`, `POST /api/jobs`, `PATCH /api/jobs/:id`, `DELETE /api/jobs/:id`, `POST /api/jobs/:id/applications`, `GET /api/applications/mine`, `PATCH /api/applications/:id/status`, owner-only `GET /api/jobs/:id/applications`, `GET /api/notifications/mine`, and owner-only `PATCH /api/notifications/:id/read`; plus auth and profile routes. `GET /api/applications/mine` accepts `q` for job title/location search, `status` for a lifecycle filter, and bounded `page`/`limit` pagination. Applying requires a resume URL on the application or profile. A unique job/applicant index prevents duplicates. Applicants can withdraw SUBMITTED or REVIEWING applications; hirers can move eligible applications through REVIEWING, SHORTLISTED, REJECTED, or HIRED. Each transition is recorded in `ApplicationStatusHistory` and creates a recipient notification. New applications notify the job owner. Notifications are private to their recipient and can be marked read. Creating a job sets `isHirer`. Google routes require configured OAuth credentials.
