# DEV-HIRE API conventions

Base path: `/api`. Request and response bodies use JSON. IDs use MongoDB ObjectId strings. Dates use ISO 8601 UTC.

- Successful list responses: `{ "data": [...], "count": 2 }`.
- Successful single resources: `{ "data": { ... } }`.
- Errors: `{ "error": { "code": "NOT_FOUND", "message": "..." } }` with an appropriate HTTP status.
- List query values are bounded. `GET /api/jobs` accepts `q`, `location`, `workplace`, `employmentType`, `minSalary`, `minExperience`, `postedWithin` (1, 7, or 30 days), `page`, and `limit` (maximum 20). It returns `data`, `count`, `page`, `limit`, and `pages`.
- Job mutations require an authenticated session and enforce server-side ownership. Only draft jobs can be deleted; published jobs can be paused or closed.
- Roles: `USER` and `ADMIN` are account roles. HIRER is a capability after a successful job post.

Implemented: `GET /api/health`, filtered/paginated job discovery, job details and owner management, application creation/status/list routes, and recipient-only notification list/read routes; auth and profile routes; plus admin-only `GET /api/admin/overview`, `GET /api/admin/users`, `PATCH /api/admin/users/:id`, `GET /api/admin/jobs`, `PATCH /api/admin/jobs/:id`, `GET /api/admin/reports`, `PATCH /api/admin/reports/:id`, and `GET /api/admin/audit`. Admin list endpoints paginate with a maximum limit of 50. User and job lists accept `q`; users/jobs/reports accept lifecycle `status`. Admin job moderation can publish, pause, close, remove, and flag posts. `ADMIN_EMAILS` in server environment configuration bootstraps verified Google accounts as ADMIN. Every admin route checks the active account role on the server. Admin changes are recorded in `AuditLog`; the current administrator cannot change their own role or status through these APIs. Application transitions create a recipient notification; notifications can be marked read. Creating a job sets `isHirer` independently from account role. Google routes require configured OAuth credentials.
