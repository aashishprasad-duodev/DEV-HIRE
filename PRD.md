# DEV-HIRE Product Requirements Document

## 1. Product summary

DEV-HIRE is a minimalist job portal where people can discover and apply for jobs, publish jobs when they need to hire, and manage activity from one account. The product supports a calm light/dark visual system, Google OAuth authentication, and a separate administrative workspace.

## 2. Goals

- Make job discovery and applications quick for candidates.
- Let any authenticated user publish and manage job posts without creating a second account.
- Keep permissions safe and easy to understand.
- Give administrators independent tools for moderation, users, jobs, and platform health.
- Provide a responsive, accessible interface in light and dark themes.

## 3. Role and permission model

| Role | How it is assigned | Core permissions |
|---|---|---|
| USER | Default after Google registration | Browse/search jobs, save jobs, apply, track applications, manage own profile |
| HIRER | A USER who creates at least one job post; can be represented as a capability/badge, not necessarily a separate account | All USER permissions plus create, edit, publish, close, and manage own job posts; review applications for own posts |
| ADMIN | Assigned manually by a trusted administrator/system configuration | Admin dashboard, manage users and roles, moderate jobs, manage reports, view audit logs, platform settings |

The same person may be both a candidate and a hirer. `is_hirer` should be derived from hirer activity or stored as a controlled profile capability. ADMIN must never be inferred from posting activity.

## 4. Target users

- Candidates looking for jobs and tracking applications.
- Professionals, recruiters, or businesses posting opportunities.
- Platform administrators managing safety, quality, and users.

## 5. Core user journeys

### Candidate

1. Sign in/register with Google OAuth.
2. Complete or review profile details.
3. Search jobs using keyword, location, type, experience, salary, and date filters.
4. Open a job and apply with a resume and optional cover note.
5. View application status: submitted, reviewing, shortlisted, rejected, or hired.

### Hirer

1. Sign in as a normal USER.
2. Choose “Post a job” and complete the job form.
3. On first successful post, show the HIRER badge/capability to other users.
4. Edit, publish/unpublish, close, or delete own posts.
5. Review applicants and update application statuses.

### Admin

1. Sign in with an allowlisted admin account.
2. Open a separate admin panel with admin-only navigation.
3. Review users, hirer/job activity, reports, and audit logs.
4. Suspend users, moderate posts, and manage role assignments.

## 6. Functional requirements

### Authentication and account

- Google OAuth login and registration.
- Secure session handling and logout.
- First login creates a USER profile automatically.
- Profile includes name, avatar, email, bio, location, skills, resume link, and social/portfolio links.
- Users can select a light, dark, or system theme preference.

### Home page

- Minimal navbar: Home, Applied Job Status, Post Job Status, Profile.
- Search field with a clear call to action.
- Featured/recent jobs and simple empty states.
- User avatar/logo at the right side with profile menu.

### Applied Job Status

- Search box available on this page.
- Filters: keyword, location, job type, experience, salary range, posted date, remote/hybrid/on-site.
- Application cards/table with job, hirer, submitted date, and current status.
- Application detail view and withdrawal option while eligible.

### Post Job Status

- Create new job form with title, description, skills, location, type, salary, experience, deadline, and status.
- List own job posts with search/filter and applicant count.
- Update/edit job details.
- Delete draft posts; archive/close published posts to preserve history.
- Status update: draft, published, paused, closed.
- Prevent one hirer from posting the same normalized job more than once while a matching draft, published, or paused post is active. Closing/removing a post or deleting its draft releases the duplicate restriction; a different hirer may post the same details.
- Applicant list and application status update for each own job.

### Admin panel

- Distinct layout and route, such as `/admin`.
- Dashboard metrics: users, active jobs, applications, reports, and recent actions.
- User search, suspend/reactivate, and role management.
- Job moderation: approve, hide, restore, or flag.
- Reports queue and audit log.
- Admin-only actions protected server-side, not only in the UI.

## 7. Design requirements

- Minimalist visual language with generous spacing and restrained borders.
- Night theme: black/near-black background, white text, muted gray surfaces.
- Day theme: white background, black text, subtle gray surfaces.
- Ensure readable contrast, visible keyboard focus, semantic HTML, and responsive layouts.
- Do not rely on color alone for statuses; use labels/icons as well.

## 8. Suggested application architecture

- Frontend: responsive web client with reusable layout, form, table, filter, modal, and status components.
- Backend: REST or typed API for auth, jobs, applications, profiles, moderation, and audit logs.
- Database: relational database based on the ERD in `ERD.md`.
- Storage: object storage or managed file service for resumes and optional profile assets.
- OAuth: Google Identity/OAuth provider with server-side token validation.

## 9. Non-functional requirements

- Server-side authorization for every protected operation.
- Validate and sanitize job/application input.
- Rate-limit authentication, applications, and report creation.
- Keep an audit record for admin actions and important status changes.
- Paginate job, application, user, and audit queries.
- Automated tests for role boundaries and job/application workflows.
- Backups, error logging, monitoring, and privacy-conscious data retention.

## 10. MVP acceptance criteria

- A new Google account is created as USER.
- A USER can search and apply to a published job.
- A USER can create a job and is then presented as a HIRER on that job/profile context.
- A HIRER can manage only their own jobs and their applicants.
- An ADMIN can access the separate panel and moderate users/jobs.
- Unauthorized users cannot access admin actions through direct API calls.
- Light and dark themes work on the primary screens.
- Applied Job Status has search and filters.
- Post Job Status supports create, update, delete/archive, and status update.

## 11. Out of scope for MVP

- Payments or premium listings.
- Built-in chat and video interviews.
- Complex recommendation/AI matching.
- Multi-company organization billing.
- Native mobile apps.

## 12. Open decisions

- Whether HIRER is a persisted role or a derived capability (`is_hirer`). Recommended: derived capability plus an optional approved hirer verification flag.
- Whether applications require a stored resume or allow external links.
- Whether job moderation is required before publication.
- Which cloud/database provider will host production.
