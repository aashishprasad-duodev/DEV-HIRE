from pathlib import Path
from docx import Document
from docx.shared import Inches, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'DEV-HIRE-Implementation-Report.docx'

doc = Document()
section = doc.sections[0]
section.top_margin = section.bottom_margin = Inches(1)
section.left_margin = section.right_margin = Inches(1)
styles = doc.styles
styles['Normal'].font.name = 'Times New Roman'
styles['Normal'].font.size = Pt(12)
styles['Normal'].paragraph_format.space_after = Pt(6)
for name, size in [('Title', 18), ('Heading 1', 15), ('Heading 2', 13)]:
    styles[name].font.name = 'Times New Roman'
    styles[name].font.size = Pt(size)
    styles[name].font.color.rgb = None
for border in styles['Title'].element.xpath('./w:pPr/w:pBdr/w:bottom'):
    border.set(qn('w:val'), 'nil')

def p(text='', style=None):
    return doc.add_paragraph(text, style)

def code(lines):
    for line in lines.strip().splitlines():
        para = doc.add_paragraph()
        para.paragraph_format.space_after = Pt(0)
        run = para.add_run(line)
        run.font.name = 'Consolas'
        run.font.size = Pt(8)

def figure(path, caption):
    para = doc.add_paragraph()
    para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    para.add_run().add_picture(str(ROOT / path), width=Inches(6.25))
    cap = doc.add_paragraph(caption)
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cap.paragraph_format.keep_with_previous = True

doc.add_paragraph('DEV-HIRE Implementation Report', 'Title')
p('Production deployment and OAuth remediation. Updated 22 December 2026.')
p('This report explains the MERN implementation, code examples, screenshots, and verified production deployment. The production API is connected to MongoDB Atlas. Google production sign-in passed after correcting secure session-cookie handling behind Vercel. Credentials are excluded from this document and the Git repository.')

doc.add_heading('1. Product and project structure', 1)
p('DEV-HIRE is a MERN job portal for candidates, people posting jobs, and administrators. PRD.md states the workflows; ERD.md records the logical data relationships; API.md defines response conventions; milestones.html tracks completion. The React client is in client/, and the Express API and MongoDB code are in server/.')
p('The account role is USER by default. HIRER is a capability after a user posts a job. ADMIN is a separate role assigned from a server-side allowlist. Job posting, applications, and administration are implemented; remaining release work covers secret storage, staging, monitoring, backups, and rollback verification.')

doc.add_heading('2. Milestone 1: foundation', 1)
p('I created the MERN projects, a GitHub Actions build workflow, and eight MongoDB models: User, Profile, Job, Application, ApplicationStatusHistory, Notification, Report, and AuditLog. The setup script creates collections and indexes. The seed script inserts two local demonstration jobs under a demonstration hirer account; it is disabled in production.')
doc.add_heading('Example: prevent duplicate applications', 2)
code("""const application = new mongoose.Schema({
  jobId: ref('Job'), applicantId: ref('User'),
  status: { type: String, default: 'SUBMITTED' }
}, { timestamps: true });
application.index({ jobId: 1, applicantId: 1 }, { unique: true });""")
p('The compound unique index permits at most one application by the same person to the same job. Future application routes must also check the signed-in user and job status.')
doc.add_heading('Example: repeatable database setup', 2)
code("""await mongoose.connect(process.env.MONGODB_URI);
for (const model of models) {
  await model.createCollection();
  await model.createIndexes();
}""")
p('Run npm --prefix server run db:setup, then npm --prefix server run db:seed for local demonstration data. The setup and seed commands completed against the local MongoDB service. The frontend production build passed, and the first GitHub CI run succeeded.')
figure('foundation-ci.jpg', 'Figure 1. The first GitHub Actions CI run completed successfully.')

doc.add_heading('3. Milestone 2: identity and profile', 1)
p('The server now exposes a Google OAuth entry route and callback using Passport, with sessions stored in MongoDB. A first successful, verified Google identity creates a USER account and Profile. Existing accounts are found by Google subject ID. Suspended accounts are refused. The signed-in user can read their own profile, update an allowed set of fields, and log out.')
doc.add_heading('Example: protect profile editing', 2)
code("""app.patch('/api/profile', requireUser, async (req, res, next) => {
  const allowed = ['bio', 'location', 'skills',
    'resumeUrl', 'portfolioUrl', 'theme'];
  const changes = Object.fromEntries(Object.entries(req.body)
    .filter(([key]) => allowed.includes(key)));
  const profile = await Profile.findOneAndUpdate(
    { userId: req.user.id }, { $set: changes },
    { new: true, upsert: true, runValidators: true });
  res.json({ data: profile });
});""")
p('The user ID comes from the authenticated session, not from a request body. The route accepts only profile fields, so a caller cannot set accountRole or isHirer through it. An unauthenticated PATCH request returned HTTP 401 in the local check.')
doc.add_heading('Frontend and theme', 2)
p('The profile screen offers Google sign-in when signed out and a profile form when signed in. The theme toggle stores LIGHT or DARK locally; for a signed-in user, it also saves the choice in Profile. Mobile navigation remains visible at narrow widths. When OAuth credentials are absent, the UI says configuration is pending.')
figure('identity-progress.jpg', 'Figure 2. The profile screen before OAuth credentials are configured.')
doc.add_heading('Identity rules and automated verification', 2)
p('I extracted Google account lookup and creation into findOrCreateGoogleUser so it can be tested with MongoDB without requiring a live Google redirect. The function requires a verified email, creates a USER with its Profile on first sign-in, rejects suspended users, and relies on the unique email index to prevent a different Google subject from taking over an account.')
code("""const email = google.emails?.[0]?.value?.toLowerCase();
if (!email || google._json?.email_verified !== true || !google.id)
  return false;
let user = await User.findOne({ googleSubject: google.id });
if (!user) {
  user = await User.create({ googleSubject: google.id, email,
    displayName: google.displayName || email,
    accountRole: 'USER' });
  await Profile.create({ userId: user.id });
}
return user.accountStatus === 'ACTIVE' ? user : false;""")
p('The example above omits only the optional avatar value; see server/src/auth.js for the exact implementation. Four automated tests in server/test/identity.test.js use a temporary local MongoDB database and explicitly create its indexes. They cover first verified sign-in and its single Profile, unverified email refusal, suspended account refusal, and email collision protection. Run npm --prefix server test. All four tests passed locally. GitHub Actions now starts a MongoDB service and runs the same suite after the client build.')
figure('identity-tests-progress.jpg', 'Figure 3. Current dark-theme profile UI captured during identity test progress.')

doc.add_heading('4. OAuth configuration and live verification', 1)
p('I created a separate DEV-HIRE Google Cloud project and an External testing OAuth consent configuration. The local web client uses the exact callback URI http://localhost:5000/api/auth/google/callback. The owner account is a test user. Only configured test users can sign in while Google publishing status remains Testing.')
code("""# server/.env (illustrative placeholders; never commit real values)
GOOGLE_CLIENT_ID=<Google web client ID>
GOOGLE_CLIENT_SECRET=<Google web client secret>
GOOGLE_CALLBACK_URL=http://localhost:5000/api/auth/google/callback
SESSION_SECRET=<long random value>""")
p('The actual values are in the ignored local server/.env file. After the server restarted, /api/auth/me reported oauthConfigured true. In Chrome, Google sign-in returned to DEV-HIRE, created a USER account and Profile, and preserved the session after a page reload. A Bio edit saved and appeared after another reload; I then cleared the test Bio. Logout returned the UI to its signed-out state. No OAuth secret is in this report or the Git repository.')
figure('oauth-profile-saved.jpg', 'Figure 4. Profile form during the successful local OAuth and profile-save check; account email is outside the screenshot.')
p('Production Google sign-in, profile access, session persistence after reload, and logout were verified after the secure session cookie fix documented in Section 13. The production callback URI is authorized on the Google web client. The client remains in Testing mode, so only configured test users can sign in.')

doc.add_heading('5. Milestone 3: job discovery and hirer posting', 1)
p('The homepage searches published jobs by title and location. Signed-in users can create drafts or publish a job, edit their own job fields, publish or pause, close, and delete drafts. The API derives ownership from the signed-in session. It does not accept hirerId from the browser. After the first successful job creation, the server sets the user isHirer capability while preserving USER as the account role.')
doc.add_heading('Example: create a job for the signed-in owner', 2)
code("""const input = jobInput(req.body);
const data = await Job.create({
  ...input, hirerId: req.user.id, status,
  ...(status === 'PUBLISHED' ? { publishedAt: new Date() } : {})
});
await User.updateOne({ _id: req.user.id }, { isHirer: true });
res.status(201).json({ data });""")
p('Job input is allowlisted and validated. The owner list filters by the session user. A delete request succeeds only for a draft; published posts are closed to preserve history. Discovery now accepts bounded keyword, location, workplace, employment type, salary floor, maximum experience, posted date, page, and page size filters. The API runs a matching count and returns page metadata. The client renders those filters, a clear action, and previous/next controls.')
doc.add_heading('Example: bounded public search', 2)
code("""const limit = Math.min(20, Math.max(1,
  Number.parseInt(req.query.limit || '9', 10) || 9));
const [data, count] = await Promise.all([
  Job.find(filter).sort({ createdAt: -1 })
    .skip((page - 1) * limit).limit(limit).lean(),
  Job.countDocuments(filter)
]);
res.json({ data, count, page, limit,
  pages: Math.ceil(count / limit) });""")
p('The client production build and server syntax check passed after this update. GitHub Actions also builds the client and runs the identity database suite. Job details now show published role information and an apply form. Job discovery and posting tasks are complete; candidate applications are tracked in Milestone 4.')
figure('job-discovery-filters.jpg', 'Figure 5. Job discovery with location and workplace filters, salary and experience limits, posted date, and paginated results.')
p('The Milestone 3 checklist is complete. The job detail and candidate application flow are documented in Milestone 4.')
doc.add_heading('6. Milestone 4: applications', 1)
p('Candidates submit a resume URL and optional cover note from the published job detail page. The resume can default from the candidate profile. The API rejects closed or expired jobs, self applications, malformed resume URLs, oversized cover notes, and duplicates. A unique index on jobId and applicantId protects the duplicate rule at the database layer.')
code("""const data = await Application.create({
  jobId: job.id, applicantId: req.user.id,
  resumeUrl, coverNote
});
await ApplicationStatusHistory.create({
  applicationId: data.id, changedBy: req.user.id,
  fromStatus: '', toStatus: 'SUBMITTED'
});""")
p('Candidates can view and search applications by job title or location, filter by lifecycle status, and use paginated results. They can withdraw while the status is SUBMITTED or REVIEWING. A job owner can review applicants and advance eligible applications to REVIEWING, SHORTLISTED, REJECTED, or HIRED. The API checks ownership on every applicant read and status change, and stores each transition in ApplicationStatusHistory. New applications notify the job owner, and hirer status changes notify the applicant. Notifications are stored for the recipient, shown in the header panel, and marked read when opened. The application and status notification flows complete Milestone 4.')
doc.add_heading('7. Milestone 5: administrator workspace', 1)
p('A separate /admin client route renders an administrator-only dashboard with counts, user search and role/account controls, job moderation, report resolution, and audit history. The server bootstraps verified Google accounts from the ADMIN_EMAILS allowlist and checks the current active accountRole on every /api/admin route. Users receive USER by default; posting a job only sets isHirer. An administrator cannot change their own role or account status from the admin API.')
code("""export function requireAdmin(req, res, next) {
  if (!req.user || req.user.accountStatus !== 'ACTIVE')
    return res.status(401).json({ error: { code: 'UNAUTHORIZED' } });
  if (req.user.accountRole !== 'ADMIN')
    return res.status(403).json({ error: { code: 'ADMIN_REQUIRED' } });
  next();
}""")
p('User, job, and report changes are recorded in AuditLog with actor, action, entity, and change metadata. Admin list endpoints paginate, and management data is returned only after server-side authorization. The local administrator email must be added to server/.env as ADMIN_EMAILS and sign in again through Google for the ADMIN role to take effect. The Admin milestone checklist is complete; quality hardening remains in Milestone 6.')
p('Repository: https://github.com/aashishprasad-duodev/DEV-HIRE')

doc.add_heading('8. Milestone 6: authorization quality', 1)
p('The admin routes are mounted in a separately testable Express router while retaining the production requireAdmin middleware. A direct HTTP integration test exercises all eight admin read and mutation endpoints. Anonymous and suspended accounts receive 401; active applicants and hirers receive 403 before database-backed handlers run. This proves that setting isHirer does not grant administrator access. GitHub Actions now syntax-checks the router and runs the authorization test with the identity suite.')
code("""for (const [method, path] of protectedRequests) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'x-test-account': 'USER:ACTIVE:true' }
  });
  assert.equal(response.status, 403);
}""")
p('Verification completed locally: server test suite passed (5 tests), both server and router syntax checks passed. The first quality task is complete; end-to-end journeys and the remaining hardening tasks are still open.')

doc.add_heading('9. Milestone 6: end-to-end journeys', 1)
p('The Express application is exported as a factory for HTTP integration tests. A deterministic Passport strategy stands in for Google’s external servers while real session middleware, account creation, MongoDB models, API handlers, and authorization remain active. The test walks through Google redirect and callback, default USER creation, job publication and HIRER capability, candidate application, owner-only status review, candidate status search, notification and history records, then ADMIN dashboard access, job moderation, audit logging, and public removal.')
code("""const admin = await login('admin');
assert.equal(admin.me.user.accountRole, 'ADMIN');
const moderation = await fetch(`${baseUrl}/api/admin/jobs/${job._id}`, {
  method: 'PATCH', headers: { cookie: admin.cookie, 'content-type': 'application/json' },
  body: JSON.stringify({ status: 'REMOVED', flagged: true })
});
assert.equal(moderation.status, 200);""")
p('The complete server suite now contains 6 passing tests, including the HTTP journey. The client production build and server/router syntax checks pass. The OAuth test provider is deterministic and local; production Google credentials are not contacted by automated tests.')

doc.add_heading('10. Milestone 6: accessibility, responsive layout, security, and performance', 1)
p('The page shell now declares English language, viewport sizing, a descriptive title, and page description. Navigation actions are real buttons with current-page state, search fields have accessible names and search landmarks, admin sections expose tab semantics, and visible keyboard focus and reduced-motion preferences are supported. Mobile CSS stacks job cards and filters, keeps navigation scrollable, constrains the applicant panel to the viewport, and adjusts the search and admin controls at 760px and 420px breakpoints. The desktop page was inspected in Chrome; a device-emulated mobile screenshot was not available in this pass.')
p('The API disables the Express signature and sends nosniff, frame denial, no-referrer, restrictive permissions, and API-only content security policy headers. Authentication and admin responses are no-store, with HSTS enabled only in production. The end-to-end journey test asserts these response headers. Frontend fonts now use the local system stack, avoiding a render-blocking Google Fonts request. The latest client build emitted a 253.36 kB JavaScript bundle (77.32 kB gzip) and 11.92 kB CSS (3.10 kB gzip). No automated WCAG audit or lab performance score has been run, so this records targeted checks rather than a formal accessibility/performance certification.')
p('The third Quality checklist item is complete for the concrete changes and checks above. Production device testing and a formal accessibility audit remain outside these targeted checks.')

doc.add_heading('11. Milestone 6: operational readiness', 1)
p('The API emits JSON request records with a generated request ID, method, path without query parameters, status, and duration. Error records include the request ID and error summary; stack traces are omitted in production. The response X-Request-Id can correlate a support report with host logs. Separate liveness and database readiness endpoints allow the platform to detect process and database failures. SIGTERM and SIGINT close the HTTP server and MongoDB connection cleanly.')
code("""app.get('/api/health/ready', (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({
    service: 'DEV-HIRE API',
    status: ready ? 'ok' : 'unavailable'
  });
});""")
p('docs/OPERATIONS.md documents Node 22 deployment, secret and OAuth configuration, HTTPS and CORS, health checks, log-drain alerts, backup retention, restore drills, smoke checks, and rollback. It includes mongodump/mongorestore examples for local operations and recommends managed encrypted snapshots and point-in-time recovery in production. The repository does not claim that a hosting vendor, backup schedule, or alert destination has already been provisioned; those account-level launch tasks remain in Milestone 7.')
p('The code quality checks and deployment runbook are complete. Production alert delivery, automated backup retention, and a restore drill still require account-level setup and verification, so they remain open in the release checklist.')

doc.add_heading('12. Milestone 7: production deployment and Atlas readiness', 1)
p('The GitHub repository is connected to the Vercel project and the client/API production deployment is live at https://dev-hire-woad.vercel.app. vercel.json sends /api requests to the managed Node.js function and the remaining paths to the Vite single-page app. The root package.json pins Node.js 22.x. Production client requests use the same-origin API path. The build script installs the locked root, server, and client dependencies before producing client/dist. The latest production API check returned three identical published DevOps records under one hirer. The new guard prevents another matching post; the existing records need an owner/admin review before any are closed.')
p('The first deployment failures had separate causes. Vercel initially used the wrong output directory and an invalid custom runtime declaration. The API bundle then missed server dependencies, compiled ESM incorrectly, and loaded Mongoose from two module locations. These were corrected by setting client/dist, bundling backend dependencies, declaring the root as ESM, and connecting through the server module used by the models. The stale localhost MongoDB URI was removed and the Atlas integration now supplies the production Secret.')
code("""// api/index.js: connect with the same Mongoose instance as the models
import { connectDatabase, createApp } from '../server/src/server.js';
const app = createApp();
let connectionPromise;
async function ensureDatabase() {
  if (!connectionPromise) {
    connectionPromise = connectDatabase(process.env.MONGODB_URI)
      .catch(error => { connectionPromise = undefined; throw error; });
  }
  await connectionPromise;
}
export default async function handler(req, res) {
  await ensureDatabase();
  return app(req, res);
}""")
p('Production verification returned HTTP 200 from /api/health/ready with database=connected, and /api/jobs returned valid JSON. The Vercel project is live; staging, alert delivery, backup retention, and the verified rollback procedure remain open.')
figure('vercel-production-screenshot.png', 'Figure 6. Archived production DEV-HIRE homepage screenshot; the live API now returns three published DevOps records.')

doc.add_page_break()
doc.add_heading('13. Production Google OAuth root cause and fix', 1)
p('The production callback URI was added to the DEV-HIRE Google web client and verified in Google Cloud. The first production sign-in returned to DEV-HIRE with auth=failed. A direct check of the live OAuth start response showed that Google received an OAuth state parameter but the response did not set the devhire.sid session cookie. The callback therefore could not validate the OAuth state.')
p('Vercel terminates HTTPS at its edge proxy before forwarding the request to Express. The app configured secure cookies in production but did not trust the proxy, so Express did not recognize the original request as HTTPS and omitted the secure session cookie. The fix is to trust the single Vercel proxy hop before session middleware is configured:')
code("""if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(session({
  name: 'devhire.sid',
  secret: process.env.SESSION_SECRET,
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production'
  }
}));""")
p('After deployment, the OAuth start response returned a secure devhire.sid cookie with Secure, HttpOnly, and SameSite=Lax. Google sign-in succeeded, /api/auth/me returned the configured account, the profile panel and ADMIN route became available, and the session persisted after reload. Sign-out cleared the session and returned the UI to its signed-out state. The production OAuth smoke check is complete. The exact implementation is in server/src/auth.js; the callback setting is documented in docs/OPERATIONS.md.')

doc.add_heading('14. Current release checklist', 1)
p('Milestones 1 through 5 are complete. Milestone 6 has code quality checks and operating documentation complete; production duplicate-post review, alert delivery, and backup/restore verification remain open. Milestone 7 records production deployment, repository connection, Atlas readiness, callback registration, trusted-proxy cookie handling, and production Google sign-in/profile/session/logout checks as complete. Remaining items include storing all secret values as encrypted Vercel Secret values, creating a staging deployment, reviewing and verifying rollback, and defining a v1.1 feedback backlog. The production site and database readiness endpoint are available.')
p('The detailed release state is in milestones.html. The current deployment and operating steps are in docs/OPERATIONS.md. No credential value, account secret, or authenticator code is included in this report.')

doc.add_heading('15. Duplicate job posting guard and edge-case audit', 1)
p('A hirer can now have only one active post with the same normalized title, description, location, workplace, and employment type. Draft, published, and paused jobs reserve that identity. Closing or removing a job, or deleting a draft, releases it. Salary, currency, experience, and skills remain editable without allowing a duplicate post. Different hirers may publish the same details.')
p('The server normalizes whitespace, case, and Unicode before hashing the job identity. A partial unique MongoDB index on hirerId and duplicateKey makes concurrent requests safe. The API also searches older jobs that do not have a duplicate key yet, so the new rule applies immediately without rewriting or deleting old records. The local demo seeder uses the same key and updates its existing seeded post when run again.')
code("""export function duplicateJobKey(job) {
  const identity = [
    canonicalText(job.title),
    canonicalText(job.description),
    canonicalText(job.location),
    canonicalText(job.workplace).toUpperCase(),
    canonicalText(job.employmentType).toUpperCase()
  ];
  return createHash('sha256').update(JSON.stringify(identity)).digest('hex');
}

job.index({ hirerId: 1, duplicateKey: 1 }, {
  unique: true,
  partialFilterExpression: { duplicateKey: { $type: 'string' } },
  name: 'unique_active_job_content_per_hirer'
});""")
code("""const duplicateKey = duplicateJobKey(input);
if (await findDuplicateJob({ hirerId: req.user.id, key: duplicateKey })) {
  return res.status(409).json({
    error: { code: 'DUPLICATE_JOB', message: 'You already have an active job post with these details' }
  });
}""")
code("""const raceResults = await Promise.all([
  request('POST', '/api/jobs', hirer.cookie, racePayload),
  request('POST', '/api/jobs', hirer.cookie, racePayload)
]);
assert.deepEqual(raceResults.map(response => response.status).sort(), [201, 409]);""")
p('The audit checks 50 cases, including Unicode and whitespace variants, attempts to spoof the server key, legacy records, concurrent submissions, edits into duplicates, admin moderation, owner boundaries, lifecycle changes, and malformed input. All 50 passed in the isolated MongoDB journey test. The full server suite passed 6 of 6 tests, and the Vite production build succeeded. The detailed case-by-case checklist is docs/EDGE-CASE-AUDIT.md.')
figure('vercel-production-screenshot.png', 'Figure 7. Archived DEV-HIRE production interface. Duplicate rejection and concurrent writes were verified through the isolated API journey test.')

doc.save(OUT)
print(OUT)
