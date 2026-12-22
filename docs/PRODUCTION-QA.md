# DEV-HIRE production route and feature audit

Target: `https://dev-hire-woad.vercel.app`. The deployed app uses MongoDB Atlas. The latest public API check returned three identical published DevOps records from one hirer. User journeys that require writes were tested against the isolated local MongoDB journey-test database instead of adding test data to production.

## Live route checks

| Route or view | Result | Evidence and limits |
| --- | --- | --- |
| `/` and Home | Partial | Homepage is live. The public API returns three identical published DevOps records under one hirer. The duplicate guard now blocks additional matching posts; those existing records were not changed. A fresh browser session was not available for a full UI replay after this deployment. |
| Profile view | Partial | Viewed while signed in as the configured administrator. Identity and profile controls rendered. The profile form was not submitted in production; profile save and theme persistence are covered by the local journey test. |
| Applied Jobs view | Pass for empty state and controls | Search and status filter changed and reset. The page correctly reported no applications for the signed-in account. |
| Post a Job view | Partial | Form and owned-jobs empty state rendered. Submitting the blank form was blocked by required fields. During this pass its authenticated `GET /api/jobs/mine` request returned 500 because the named route came after `/api/jobs/:id`; that route-order defect was fixed and deployed. The authenticated view was not re-opened after the browser-control session was interrupted. |
| Notifications panel | Pass for empty state | Panel opened and closed; production had no notifications. |
| `/admin` and Admin view | Partial | Direct `/admin` request returned the SPA shell with HTTP 200. Browser control ended before the signed-in Admin tabs could be visited. Admin endpoints and actions were exercised in the local isolated journey test. |
| Job detail and Apply | Partial | Published job records exist, but the detail and application UI was not replayed after the latest deployment. The local test covers job detail lookup, application submission, duplicate rejection, status changes, and withdrawal. No production applications were submitted. |

The React app exposes Home, Profile, Applied Jobs, and Post a Job as client-side views under `/`; `/admin` is the only separate app path. Job detail opens from a published job card.

## Production API checks

| Request | Result |
| --- | --- |
| `GET /api/health/live` | `200`, live |
| `GET /api/health/ready` | `200`, Atlas connected |
| `GET /api/auth/me` without a browser session | `200`, signed out |
| `GET /api/jobs` | `200`, three published records; all three are matching DevOps posts from one hirer |
| `GET /api/jobs/mine` without a session | `401 UNAUTHORIZED` after the route fix |
| `GET /api/applications/mine` without a session | `401 UNAUTHORIZED` |
| `GET /api/notifications/mine` without a session | `401 UNAUTHORIZED` |
| `GET /api/admin/overview` without a session | `401 UNAUTHORIZED` |
| `GET /api/jobs/not-an-object-id` | `404 NOT_FOUND` |

## Duplicate-post finding

The API returned three already-published records with the same hirer, title, description, location, workplace, and employment type. The new create/update/admin guard rejects another matching active post and checks legacy rows without a key. The three existing records were not closed or deleted because their applications were not available for review in this session. No production job records were created or changed by this pass. A hirer or administrator should review the three records and choose which post to retain before the others are closed.

## Isolated end-to-end coverage

`npm --prefix server test` passes 6/6 tests. The journey test uses a random local MongoDB database and covers:

- Google-strategy test sign-in, default USER and allowlisted ADMIN roles, profile updates, theme persistence, and logout.
- Draft creation, edit, deletion, publishing, pausing, republishing, closing, hirer ownership, and filtered job search.
- Application submission, duplicate refusal, candidate search/status filtering, hirer review and status progression, withdrawal, and notification read state.
- Admin overview, user search and role/status management, self-change protection, job moderation, report resolution, and audit entries.
- Anonymous access refusal for protected routes and a 404 for malformed job IDs.

## Fixes found during the audit

1. `/api/jobs/mine` was registered after `/api/jobs/:id`. Express treated `mine` as a job ID and Mongoose returned a cast error as HTTP 500. The named route now precedes the dynamic route; regression tests verify anonymous `401` and authenticated `200`.
2. Malformed public job IDs now return `404` rather than a cast-error `500`.
3. `Report.resolvedBy` was required even while a report was still OPEN. It is now optional until an administrator resolves or dismisses the report; the journey test verifies the resolution fields.

## Remaining gaps and limits

- The PRD describes saved jobs, but the client has no saved-job control or API route.
- The Admin panel can review and resolve reports, but there is no user-facing report-submission control or API route to populate that queue.
- The empty production database prevents live testing of job detail, application submission, and hirer CRUD without creating public/test data. Those flows passed in the isolated journey test.
- The app update removed the browser-control tool before the Admin UI and post-deploy authenticated hirer screen could be rechecked. The anonymous production API checks and the authenticated local journey passed.
- The theme toggle was exercised and the last observed setting was Light. Switch it once in the app if the prior preference was Dark.
