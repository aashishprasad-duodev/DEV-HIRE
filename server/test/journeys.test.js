import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

const base = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017';
if (!/^mongodb:\/\/127\.0\.0\.1:27017\/?$/.test(base)) throw new Error('Journey tests require a local MongoDB service');
const databaseName = `dev_hire_journey_test_${randomUUID().replaceAll('-', '')}`;
process.env.MONGODB_URI = `${base.replace(/\/$/, '')}/${databaseName}`;
process.env.ADMIN_EMAILS = 'admin@journey-test.example';
process.env.CLIENT_URL = 'http://localhost:5173';

const { createApp } = await import('../src/server.js');
const { findOrCreateGoogleUser } = await import('../src/auth.js');
const { Application, ApplicationStatusHistory, AuditLog, Job, Notification, Profile, Report, User } = await import('../src/models.js');

const identities = {
  hirer: { id: 'journey-hirer', displayName: 'Test Hirer', emails: [{ value: 'hirer@journey-test.example' }], _json: { email_verified: true } },
  candidate: { id: 'journey-candidate', displayName: 'Test Candidate', emails: [{ value: 'candidate@journey-test.example' }], _json: { email_verified: true } },
  candidate2: { id: 'journey-candidate-2', displayName: 'Second Candidate', emails: [{ value: 'candidate2@journey-test.example' }], _json: { email_verified: true } },
  admin: { id: 'journey-admin', displayName: 'Test Admin', emails: [{ value: 'admin@journey-test.example' }], _json: { email_verified: true } }
};

class JourneyGoogleStrategy {
  name = 'google';
  authenticate(req) {
    if (req.path === '/api/auth/google') { req.session.oauthTestStarted = true; return req.session.save(error => error ? this.error(error) : this.redirect('https://accounts.google.com/o/oauth2/v2/auth?client_id=journey-test')); }
    const identity = identities[String(req.query.identity || '')];
    if (!identity) return this.fail({ message: 'Unknown test identity' }, 401);
    findOrCreateGoogleUser(identity).then(user => user ? this.success(user) : this.fail({ message: 'Identity denied' }, 401)).catch(error => this.error(error));
  }
}

before(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  for (const model of [User, Profile, Job, Application, ApplicationStatusHistory, Notification, AuditLog]) await model.createIndexes();
});
after(async () => {
  if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('OAuth, job publishing, application review, and admin moderation journeys complete end to end', async t => {
  const app = createApp({ googleStrategy: new JourneyGoogleStrategy() });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve, reject) => { server.closeAllConnections(); server.close(error => error ? reject(error) : resolve()); });
    await app.locals.sessionStore.close();
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const live = await fetch(`${baseUrl}/api/health/live`);
  assert.equal(live.status, 200);
  assert.equal((await live.json()).status, 'ok');
  const ready = await fetch(`${baseUrl}/api/health/ready`);
  assert.equal(ready.status, 200);
  assert.equal((await ready.json()).database, 'connected');
  const anonymousJobs = await fetch(`${baseUrl}/api/jobs/mine`);
  assert.equal(anonymousJobs.status, 401);
  const malformedJobId = await fetch(`${baseUrl}/api/jobs/not-an-object-id`);
  assert.equal(malformedJobId.status, 404);

  async function login(identity) {
    const start = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
    assert.equal(start.status, 302);
    assert.match(start.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
    assert.equal(start.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(start.headers.get('x-frame-options'), 'DENY');
    assert.equal(start.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(start.headers.get('x-powered-by'), null);
    assert.equal(start.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    assert.match(start.headers.get('location'), /^https:\/\/accounts\.google\.com\//);
    const cookie = start.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie, 'OAuth start should establish a session cookie');
    const callback = await fetch(`${baseUrl}/api/auth/google/callback?identity=${identity}`, { headers: { cookie }, redirect: 'manual' });
    assert.equal(callback.status, 302);
    assert.equal(callback.headers.get('location'), 'http://localhost:5173/?auth=success');
    const sessionCookie = callback.headers.get('set-cookie')?.split(';')[0] || cookie;
    const meResponse = await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie: sessionCookie } });
    assert.equal(meResponse.status, 200);
    const me = (await meResponse.json()).data;
    assert.ok(me?.user);
    return { cookie: sessionCookie, me };
  }

  const hirer = await login('hirer');
  assert.equal(hirer.me.user.accountRole, 'USER');
  assert.equal(hirer.me.user.isHirer, false);
  const profileResponse = await fetch(`${baseUrl}/api/profile`, {
    method: 'PATCH', headers: { cookie: hirer.cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ bio: 'QA profile', location: 'Remote', skills: ['Node.js'], resumeUrl: 'https://example.test/resume.pdf', portfolioUrl: 'https://example.test', theme: 'DARK' })
  });
  assert.equal(profileResponse.status, 200);
  assert.equal((await profileResponse.json()).data.theme, 'DARK');
  const emptyHirerJobs = await fetch(`${baseUrl}/api/jobs/mine`, { headers: { cookie: hirer.cookie } });
  assert.equal(emptyHirerJobs.status, 200);
  assert.equal((await emptyHirerJobs.json()).count, 0);

  const draftResponse = await fetch(`${baseUrl}/api/jobs`, {
    method: 'POST', headers: { cookie: hirer.cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Disposable Journey Draft', description: 'Draft lifecycle check', location: 'Remote', workplace: 'REMOTE', employmentType: 'FULL_TIME', status: 'DRAFT' })
  });
  assert.equal(draftResponse.status, 201);
  const draft = (await draftResponse.json()).data;
  const draftEdit = await fetch(`${baseUrl}/api/jobs/${draft._id}`, {
    method: 'PATCH', headers: { cookie: hirer.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Edited Journey Draft' })
  });
  assert.equal(draftEdit.status, 200);
  assert.equal((await draftEdit.json()).data.title, 'Edited Journey Draft');
  const draftDelete = await fetch(`${baseUrl}/api/jobs/${draft._id}`, { method: 'DELETE', headers: { cookie: hirer.cookie } });
  assert.equal(draftDelete.status, 200);
  assert.equal((await draftDelete.json()).data.deleted, true);

  const jobResponse = await fetch(`${baseUrl}/api/jobs`, {
    method: 'POST', headers: { cookie: hirer.cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Journey Test Engineer', description: 'End-to-end test role', location: 'Remote', workplace: 'REMOTE', employmentType: 'FULL_TIME', salaryMin: 60000, salaryMax: 90000, experienceYears: 3, skills: ['Node.js'], status: 'PUBLISHED' })
  });
  assert.equal(jobResponse.status, 201);
  const job = (await jobResponse.json()).data;
  assert.equal(job.status, 'PUBLISHED');
  const hirerJobs = await fetch(`${baseUrl}/api/jobs/mine`, { headers: { cookie: hirer.cookie } });
  assert.equal(hirerJobs.status, 200);
  assert.equal((await hirerJobs.json()).count, 1);
  const pauseJob = await fetch(`${baseUrl}/api/jobs/${job._id}`, {
    method: 'PATCH', headers: { cookie: hirer.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'PAUSED' })
  });
  assert.equal(pauseJob.status, 200);
  assert.equal((await (await fetch(`${baseUrl}/api/jobs/${job._id}`)).json()).error.code, 'NOT_FOUND');
  const resumeJob = await fetch(`${baseUrl}/api/jobs/${job._id}`, {
    method: 'PATCH', headers: { cookie: hirer.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'PUBLISHED' })
  });
  assert.equal(resumeJob.status, 200);
  const filteredJobs = await fetch(`${baseUrl}/api/jobs?q=Journey%20Test&location=Remote&workplace=REMOTE&employmentType=FULL_TIME&minSalary=60000&minExperience=3&postedWithin=30&limit=1`);
  assert.equal((await filteredJobs.json()).count, 1);
  const hirerAfterPost = await (await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie: hirer.cookie } })).json();
  assert.equal(hirerAfterPost.data.user.isHirer, true);

  const candidate = await login('candidate');
  assert.equal(candidate.me.user.accountRole, 'USER');
  const publicJobs = await (await fetch(`${baseUrl}/api/jobs?q=Journey%20Test%20Engineer&workplace=REMOTE`)).json();
  assert.equal(publicJobs.count, 1);
  assert.equal(publicJobs.data[0]._id, job._id);
  const applicationResponse = await fetch(`${baseUrl}/api/jobs/${job._id}/applications`, {
    method: 'POST', headers: { cookie: candidate.cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ resumeUrl: 'https://example.test/candidate-resume.pdf', coverNote: 'Interested in the role.' })
  });
  assert.equal(applicationResponse.status, 201);
  const application = (await applicationResponse.json()).data;
  assert.equal(application.status, 'SUBMITTED');
  const candidateApplicationsInitial = await fetch(`${baseUrl}/api/applications/mine?q=Journey%20Test&status=SUBMITTED&page=1&limit=1`, { headers: { cookie: candidate.cookie } });
  assert.equal(candidateApplicationsInitial.status, 200);
  assert.equal((await candidateApplicationsInitial.json()).count, 1);
  const duplicateResponse = await fetch(`${baseUrl}/api/jobs/${job._id}/applications`, {
    method: 'POST', headers: { cookie: candidate.cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ resumeUrl: 'https://example.test/candidate-resume.pdf' })
  });
  assert.equal(duplicateResponse.status, 409);

  const candidateCannotReview = await fetch(`${baseUrl}/api/applications/${application._id}/status`, {
    method: 'PATCH', headers: { cookie: candidate.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'HIRED' })
  });
  assert.equal(candidateCannotReview.status, 403);
  const ownerApplications = await fetch(`${baseUrl}/api/jobs/${job._id}/applications`, { headers: { cookie: hirer.cookie } });
  assert.equal((await ownerApplications.json()).count, 1);
  const ownerNotifications = await fetch(`${baseUrl}/api/notifications/mine`, { headers: { cookie: hirer.cookie } });
  const notificationsForOwner = await ownerNotifications.json();
  assert.equal(ownerNotifications.status, 200);
  assert.equal(notificationsForOwner.unreadCount, 1);
  const readSubmission = await fetch(`${baseUrl}/api/notifications/${notificationsForOwner.data[0]._id}/read`, { method: 'PATCH', headers: { cookie: hirer.cookie } });
  assert.equal(readSubmission.status, 200);
  assert.equal((await (await fetch(`${baseUrl}/api/notifications/mine`, { headers: { cookie: hirer.cookie } })).json()).unreadCount, 0);
  const reviewResponse = await fetch(`${baseUrl}/api/applications/${application._id}/status`, {
    method: 'PATCH', headers: { cookie: hirer.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'REVIEWING' })
  });
  assert.equal(reviewResponse.status, 200);
  const shortlistResponse = await fetch(`${baseUrl}/api/applications/${application._id}/status`, {
    method: 'PATCH', headers: { cookie: hirer.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'SHORTLISTED' })
  });
  assert.equal(shortlistResponse.status, 200);
  const hireResponse = await fetch(`${baseUrl}/api/applications/${application._id}/status`, {
    method: 'PATCH', headers: { cookie: hirer.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'HIRED' })
  });
  assert.equal(hireResponse.status, 200);
  const candidateApplications = await (await fetch(`${baseUrl}/api/applications/mine?q=Journey%20Test&status=REVIEWING`, { headers: { cookie: candidate.cookie } })).json();
  assert.equal(candidateApplications.count, 0);
  const hiredApplications = await (await fetch(`${baseUrl}/api/applications/mine?q=Journey%20Test&status=HIRED`, { headers: { cookie: candidate.cookie } })).json();
  assert.equal(hiredApplications.count, 1);
  assert.equal(hiredApplications.data[0].status, 'HIRED');
  assert.equal(await Notification.countDocuments({ recipientId: hirer.me.user.id, type: 'APPLICATION_SUBMITTED' }), 1);
  assert.equal(await Notification.countDocuments({ recipientId: candidate.me.user.id, type: 'APPLICATION_STATUS_CHANGED' }), 3);
  assert.equal(await ApplicationStatusHistory.countDocuments({ applicationId: application._id }), 4);

  const secondCandidate = await login('candidate2');
  const secondApplicationResponse = await fetch(`${baseUrl}/api/jobs/${job._id}/applications`, {
    method: 'POST', headers: { cookie: secondCandidate.cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ resumeUrl: 'https://example.test/second-resume.pdf' })
  });
  assert.equal(secondApplicationResponse.status, 201);
  const secondApplication = (await secondApplicationResponse.json()).data;
  const withdrawal = await fetch(`${baseUrl}/api/applications/${secondApplication._id}/status`, {
    method: 'PATCH', headers: { cookie: secondCandidate.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'WITHDRAWN' })
  });
  assert.equal(withdrawal.status, 200);
  assert.equal((await withdrawal.json()).data.status, 'WITHDRAWN');
  const allOwnerApplications = await fetch(`${baseUrl}/api/jobs/${job._id}/applications`, { headers: { cookie: hirer.cookie } });
  assert.equal((await allOwnerApplications.json()).count, 2);
  const closeJob = await fetch(`${baseUrl}/api/jobs/${job._id}`, {
    method: 'PATCH', headers: { cookie: hirer.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'CLOSED' })
  });
  assert.equal(closeJob.status, 200);
  assert.equal((await (await fetch(`${baseUrl}/api/jobs?q=Journey%20Test`)).json()).count, 0);

  const admin = await login('admin');
  assert.equal(admin.me.user.accountRole, 'ADMIN');
  const overviewResponse = await fetch(`${baseUrl}/api/admin/overview`, { headers: { cookie: admin.cookie } });
  assert.equal(overviewResponse.status, 200);
  assert.equal(overviewResponse.headers.get('cache-control'), 'no-store');
  const searchedUsers = await fetch(`${baseUrl}/api/admin/users?q=Candidate&status=ACTIVE&page=1&limit=1`, { headers: { cookie: admin.cookie } });
  const userPage = await searchedUsers.json();
  assert.equal(searchedUsers.status, 200);
  assert.equal(userPage.count, 2);
  assert.equal(userPage.pages, 2);
  const managedUser = await fetch(`${baseUrl}/api/admin/users/${secondCandidate.me.user.id}`, {
    method: 'PATCH', headers: { cookie: admin.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ accountRole: 'ADMIN', accountStatus: 'SUSPENDED' })
  });
  assert.equal(managedUser.status, 200);
  assert.equal((await managedUser.json()).data.accountStatus, 'SUSPENDED');
  const selfChange = await fetch(`${baseUrl}/api/admin/users/${admin.me.user.id}`, {
    method: 'PATCH', headers: { cookie: admin.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ accountStatus: 'SUSPENDED' })
  });
  assert.equal(selfChange.status, 400);
  const closedJobs = await fetch(`${baseUrl}/api/admin/jobs?q=Journey%20Test&status=CLOSED`, { headers: { cookie: admin.cookie } });
  assert.equal((await closedJobs.json()).count, 1);
  const report = await Report.create({ reporterId: secondCandidate.me.user.id, jobId: job._id, reason: 'TEST', details: 'Synthetic moderation fixture', status: 'OPEN' });
  const reports = await fetch(`${baseUrl}/api/admin/reports?status=OPEN`, { headers: { cookie: admin.cookie } });
  assert.equal((await reports.json()).count, 1);
  const resolveReport = await fetch(`${baseUrl}/api/admin/reports/${report.id}`, {
    method: 'PATCH', headers: { cookie: admin.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'RESOLVED' })
  });
  assert.equal(resolveReport.status, 200);
  const resolvedReport = await Report.findById(report.id).lean();
  assert.equal(String(resolvedReport.resolvedBy), admin.me.user.id);
  assert.ok(resolvedReport.resolvedAt);
  const moderation = await fetch(`${baseUrl}/api/admin/jobs/${job._id}`, {
    method: 'PATCH', headers: { cookie: admin.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'REMOVED', flagged: true })
  });
  assert.equal(moderation.status, 200);
  const auditResponse = await fetch(`${baseUrl}/api/admin/audit`, { headers: { cookie: admin.cookie } });
  assert.ok((await auditResponse.json()).count >= 3);
  const logout = await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST', headers: { cookie: candidate.cookie } });
  assert.equal(logout.status, 200);
  assert.equal((await logout.json()).data.loggedOut, true);
  assert.equal((await (await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie: candidate.cookie } })).json()).data, null);
  const removedJob = await fetch(`${baseUrl}/api/jobs/${job._id}`);
  assert.equal(removedJob.status, 404);
});
