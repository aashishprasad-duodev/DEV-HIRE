import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Application, ApplicationStatusHistory, AuditLog, Job, Notification, Profile, Report, User } from './models.js';
import { configureAuth, requireUser } from './auth.js';
import { createAdminRouter } from './admin-router.js';
import { ACTIVE_JOB_STATUSES, duplicateJobKey, findDuplicateJob, isDuplicateJobError } from './job-duplicates.js';

export function createApp(authOptions) {
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (req.path.startsWith('/api/auth/') || req.path.startsWith('/api/admin/')) res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  req.requestId = randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  const startedAt = Date.now();
  res.on('finish', () => console.info(JSON.stringify({
    level: res.statusCode >= 500 ? 'error' : 'info', event: 'http_request',
    requestId: req.requestId, method: req.method, path: req.path,
    status: res.statusCode, durationMs: Date.now() - startedAt
  })));
  next();
});
configureAuth(app, authOptions);
app.use(createAdminRouter());
app.get('/api/health/live', (_req, res) => res.json({ service: 'DEV-HIRE API', status: 'ok' }));
app.get('/api/health/ready', (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ service: 'DEV-HIRE API', status: ready ? 'ok' : 'unavailable', database: ready ? 'connected' : 'disconnected' });
});
app.get('/api/health', (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ service: 'DEV-HIRE API', status: ready ? 'ok' : 'unavailable' });
});
app.get('/api/jobs', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const filter = { status: 'PUBLISHED' };
    const location = String(req.query.location || '').trim().slice(0, 100);
    const workplace = String(req.query.workplace || '').toUpperCase();
    const employmentType = String(req.query.employmentType || '').toUpperCase();
    const minSalary = req.query.minSalary === undefined ? undefined : Number(req.query.minSalary);
    const minExperience = req.query.minExperience === undefined ? undefined : Number(req.query.minExperience);
    const postedWithin = Number(req.query.postedWithin || 0);
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(20, Math.max(1, Number.parseInt(req.query.limit || '9', 10) || 9));
    if (location) filter.location = new RegExp(location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (workplace && ['REMOTE', 'HYBRID', 'ONSITE'].includes(workplace)) filter.workplace = workplace;
    if (employmentType && ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP'].includes(employmentType)) filter.employmentType = employmentType;
    if (Number.isFinite(minSalary) && minSalary >= 0) filter.salaryMax = { $gte: minSalary };
    if (Number.isFinite(minExperience) && minExperience >= 0) filter.experienceYears = { $lte: minExperience };
    if ([1, 7, 30].includes(postedWithin)) filter.createdAt = { $gte: new Date(Date.now() - postedWithin * 86400000) };
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [{ title: new RegExp(escaped, 'i') }, { location: new RegExp(escaped, 'i') }, { skills: new RegExp(escaped, 'i') }];
    }
    const [data, count] = await Promise.all([Job.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), Job.countDocuments(filter)]);
    res.json({ data, count, page, limit, pages: Math.ceil(count / limit) });
  } catch (error) { next(error); }
});
app.get('/api/jobs/mine', requireUser, async (req, res, next) => {
  try { const data = await Job.find({ hirerId: req.user.id, status: { $ne: 'REMOVED' } }).sort({ updatedAt: -1 }).lean(); res.json({ data, count: data.length }); }
  catch (error) { next(error); }
});
app.get('/api/jobs/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Published job not found' } });
    const data = await Job.findOne({ _id: req.params.id, status: 'PUBLISHED' }).populate('hirerId', 'displayName avatarUrl isHirer').lean();
    if (!data) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Published job not found' } });
    res.json({ data });
  } catch (error) { next(error); }
});
app.get('/api/applications/mine', requireUser, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(20, Math.max(1, Number.parseInt(req.query.limit || '10', 10) || 10));
    const query = { applicantId: req.user.id };
    if (req.query.status && ['SUBMITTED','REVIEWING','SHORTLISTED','REJECTED','HIRED','WITHDRAWN'].includes(String(req.query.status).toUpperCase())) query.status = String(req.query.status).toUpperCase();
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const matchingJobs = await Job.find({ $or: [{ title: new RegExp(escaped, 'i') }, { location: new RegExp(escaped, 'i') }] }).distinct('_id');
      query.jobId = { $in: matchingJobs };
    }
    const [data, count] = await Promise.all([Application.find(query).sort({ appliedAt: -1 }).skip((page - 1) * limit).limit(limit).populate({ path: 'jobId', select: 'title location workplace employmentType status hirerId', populate: { path: 'hirerId', select: 'displayName' } }).lean(), Application.countDocuments(query)]);
    res.json({ data, count, page, limit, pages: Math.ceil(count / limit) });
  } catch (error) { next(error); }
});
app.get('/api/notifications/mine', requireUser, async (req, res, next) => {
  try {
    const limit = Math.min(20, Math.max(1, Number.parseInt(req.query.limit || '10', 10) || 10));
    const [data, unreadCount] = await Promise.all([
      Notification.find({ recipientId: req.user.id }).sort({ createdAt: -1 }).limit(limit).populate({ path: 'applicationId', select: 'jobId', populate: { path: 'jobId', select: 'title' } }).lean(),
      Notification.countDocuments({ recipientId: req.user.id, readAt: null })
    ]);
    res.json({ data, unreadCount });
  } catch (error) { next(error); }
});
app.patch('/api/notifications/:id/read', requireUser, async (req, res, next) => {
  try {
    const data = await Notification.findOneAndUpdate({ _id: req.params.id, recipientId: req.user.id, readAt: null }, { $set: { readAt: new Date() } }, { new: true }).lean();
    if (!data) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unread notification not found' } });
    res.json({ data });
  } catch (error) { next(error); }
});
app.post('/api/jobs/:id/applications', requireUser, async (req, res, next) => {
  try {
    const job = await Job.findOne({ _id: req.params.id, status: 'PUBLISHED' });
    if (!job) return res.status(404).json({ error: { code: 'JOB_UNAVAILABLE', message: 'This job is not accepting applications' } });
    if (String(job.hirerId) === String(req.user.id)) return res.status(400).json({ error: { code: 'OWN_JOB', message: 'You cannot apply to your own job' } });
    if (job.applicationDeadline && job.applicationDeadline < new Date()) return res.status(409).json({ error: { code: 'DEADLINE_PASSED', message: 'The application deadline has passed' } });
    const coverNote = String(req.body.coverNote || '').trim();
    const profile = await Profile.findOne({ userId: req.user.id }).lean();
    const resumeUrl = String(req.body.resumeUrl || profile?.resumeUrl || '').trim();
    if (resumeUrl.length > 2048 || (resumeUrl && !/^https?:\/\//i.test(resumeUrl))) return res.status(400).json({ error: { code: 'INVALID_RESUME', message: 'Resume must be a valid HTTP(S) URL' } });
    if (coverNote.length > 4000) return res.status(400).json({ error: { code: 'INVALID_COVER_NOTE', message: 'Cover note must be 4,000 characters or fewer' } });
    if (!resumeUrl) return res.status(400).json({ error: { code: 'RESUME_REQUIRED', message: 'Add a resume URL to your profile or application' } });
    const data = await Application.create({ jobId: job.id, applicantId: req.user.id, resumeUrl, coverNote });
    await ApplicationStatusHistory.create({ applicationId: data.id, changedBy: req.user.id, fromStatus: '', toStatus: 'SUBMITTED', note: 'Application submitted' });
    await Notification.create({ recipientId: job.hirerId, applicationId: data.id, type: 'APPLICATION_SUBMITTED', title: 'New application', message: `${req.user.displayName || 'A candidate'} applied for ${job.title}.` });
    res.status(201).json({ data });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: { code: 'ALREADY_APPLIED', message: 'You have already applied to this job' } });
    next(error);
  }
});
app.patch('/api/applications/:id/status', requireUser, async (req, res, next) => {
  try {
    const application = await Application.findById(req.params.id).populate('jobId');
    if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found' } });
    const isOwner = String(application.jobId.hirerId) === String(req.user.id);
    const isApplicant = String(application.applicantId) === String(req.user.id);
    const nextStatus = String(req.body.status || '').toUpperCase();
    const applicantAllowed = isApplicant && ['WITHDRAWN'].includes(nextStatus) && ['SUBMITTED','REVIEWING'].includes(application.status);
    const hirerAllowed = isOwner && ['REVIEWING','SHORTLISTED','REJECTED','HIRED'].includes(nextStatus) && ['SUBMITTED','REVIEWING','SHORTLISTED'].includes(application.status);
    if (!applicantAllowed && !hirerAllowed) return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You cannot make this application status change' } });
    const fromStatus = application.status;
    application.status = nextStatus; await application.save();
    await ApplicationStatusHistory.create({ applicationId: application.id, changedBy: req.user.id, fromStatus, toStatus: nextStatus, note: String(req.body.note || '').slice(0, 500) });
    if (isOwner) await Notification.create({ recipientId: application.applicantId, applicationId: application.id, type: 'APPLICATION_STATUS_CHANGED', title: 'Application update', message: `Your application for ${application.jobId.title} is now ${nextStatus.toLowerCase().replace('_', ' ')}.` });
    res.json({ data: application });
  } catch (error) { next(error); }
});
app.get('/api/jobs/:id/applications', requireUser, async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id).select('hirerId').lean();
    if (!job || String(job.hirerId) !== String(req.user.id)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
    const data = await Application.find({ jobId: req.params.id }).sort({ appliedAt: -1 }).populate('applicantId', 'displayName email avatarUrl').lean();
    res.json({ data, count: data.length });
  } catch (error) { next(error); }
});
const jobFields = ['title', 'description', 'location', 'workplace', 'employmentType', 'salaryMin', 'salaryMax', 'currency', 'experienceYears', 'skills', 'applicationDeadline'];
function jobInput(body, partial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('Job details must be a JSON object'), { status: 400 });
  const input = {};
  for (const field of jobFields) if (body[field] !== undefined) input[field] = body[field];
  if (!partial && (!input.title || !input.description || !input.location || !input.workplace || !input.employmentType)) throw Object.assign(new Error('Title, description, location, workplace, and employment type are required'), { status: 400 });
  for (const field of ['title', 'description', 'location']) if (input[field] !== undefined && (typeof input[field] !== 'string' || !input[field].trim())) throw Object.assign(new Error(`${field} must be a non-empty string`), { status: 400 });
  for (const field of ['workplace', 'employmentType']) if (input[field] !== undefined && (typeof input[field] !== 'string' || !input[field].trim())) throw Object.assign(new Error(`${field} must be a non-empty string`), { status: 400 });
  if (input.workplace !== undefined) input.workplace = typeof input.workplace === 'string' ? input.workplace.toUpperCase() : input.workplace;
  if (input.employmentType !== undefined) input.employmentType = typeof input.employmentType === 'string' ? input.employmentType.toUpperCase() : input.employmentType;
  if (input.title && input.title.trim().length > 120) throw Object.assign(new Error('Title must be 120 characters or fewer'), { status: 400 });
  if (input.description && input.description.trim().length > 10000) throw Object.assign(new Error('Description must be 10,000 characters or fewer'), { status: 400 });
  if (input.skills !== undefined && (!Array.isArray(input.skills) || input.skills.length > 30 || input.skills.some(skill => typeof skill !== 'string' || skill.length > 40))) throw Object.assign(new Error('Skills must be a list of up to 30 short labels'), { status: 400 });
  for (const field of ['salaryMin', 'salaryMax', 'experienceYears']) if (input[field] !== undefined && (input[field] === null || input[field] === '' || !Number.isFinite(Number(input[field])) || Number(input[field]) < 0)) throw Object.assign(new Error(`${field} must be a non-negative number`), { status: 400 });
  if (input.salaryMin != null && input.salaryMax != null && Number(input.salaryMin) > Number(input.salaryMax)) throw Object.assign(new Error('Minimum salary cannot exceed maximum salary'), { status: 400 });
  if (input.workplace && !['REMOTE', 'HYBRID', 'ONSITE'].includes(input.workplace)) throw Object.assign(new Error('Invalid workplace'), { status: 400 });
  if (input.employmentType && !['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP'].includes(input.employmentType)) throw Object.assign(new Error('Invalid employment type'), { status: 400 });
  if (input.applicationDeadline && Number.isNaN(Date.parse(input.applicationDeadline))) throw Object.assign(new Error('Invalid application deadline'), { status: 400 });
  if (input.title !== undefined) input.title = input.title.trim();
  if (input.description !== undefined) input.description = input.description.trim();
  if (input.location !== undefined) input.location = input.location.trim();
  return input;
}
app.post('/api/jobs', requireUser, async (req, res, next) => {
  try {
    const input = jobInput(req.body);
    const status = String(req.body.status || 'DRAFT').toUpperCase();
    if (!['DRAFT', 'PUBLISHED'].includes(status)) return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'New jobs can start as DRAFT or PUBLISHED' } });
    const duplicateKey = duplicateJobKey(input);
    if (await findDuplicateJob({ hirerId: req.user.id, key: duplicateKey })) return res.status(409).json({ error: { code: 'DUPLICATE_JOB', message: 'You already have an active job post with these details' } });
    const data = await Job.create({ ...input, hirerId: req.user.id, duplicateKey, status, ...(status === 'PUBLISHED' ? { publishedAt: new Date() } : {}) });
    await User.updateOne({ _id: req.user.id }, { isHirer: true });
    res.status(201).json({ data });
  } catch (error) {
    if (isDuplicateJobError(error)) return res.status(409).json({ error: { code: 'DUPLICATE_JOB', message: 'You already have an active job post with these details' } });
    next(error);
  }
});
app.patch('/api/jobs/:id', requireUser, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
    const job = await Job.findById(req.params.id);
    if (!job || String(job.hirerId) !== String(req.user.id)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
    const changes = jobInput(req.body, true);
    if (!Object.keys(changes).length && req.body.status === undefined) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Provide at least one job field to update' } });
    if (req.body.status !== undefined) {
      const nextStatus = String(req.body.status).toUpperCase();
      if (!['DRAFT', 'PUBLISHED', 'PAUSED', 'CLOSED'].includes(nextStatus)) return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Invalid job status' } });
      changes.status = nextStatus;
      if (nextStatus === 'PUBLISHED' && !job.publishedAt) changes.publishedAt = new Date();
    }
    Object.assign(job, changes);
    if (ACTIVE_JOB_STATUSES.includes(job.status)) {
      job.duplicateKey = duplicateJobKey(job);
      if (await findDuplicateJob({ hirerId: job.hirerId, key: job.duplicateKey, excludeId: job._id })) return res.status(409).json({ error: { code: 'DUPLICATE_JOB', message: 'You already have an active job post with these details' } });
    } else job.duplicateKey = undefined;
    await job.save();
    res.json({ data: job });
  } catch (error) {
    if (isDuplicateJobError(error)) return res.status(409).json({ error: { code: 'DUPLICATE_JOB', message: 'You already have an active job post with these details' } });
    next(error);
  }
});
app.delete('/api/jobs/:id', requireUser, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
    const job = await Job.findById(req.params.id);
    if (!job || String(job.hirerId) !== String(req.user.id)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
    if (job.status !== 'DRAFT') return res.status(409).json({ error: { code: 'JOB_NOT_DRAFT', message: 'Only draft jobs can be deleted; close published jobs instead' } });
    await job.deleteOne(); res.json({ data: { deleted: true } });
  } catch (error) { next(error); }
});
app.use('/api', (_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } }));
app.use((error, _req, res, _next) => {
  console.error(JSON.stringify({ level: 'error', event: 'request_error', requestId: _req.requestId, method: _req.method, path: _req.path, status: error.status || 500, name: error.name, message: error.message, stack: process.env.NODE_ENV === 'production' ? undefined : error.stack }));
  res.status(error.status || 500).json({ error: { code: error.status ? 'INVALID_INPUT' : 'INTERNAL_ERROR', message: error.status ? error.message : 'Unexpected server error' } });
});
return app;
}

let jobIndexPromise;
export async function connectDatabase(uri = process.env.MONGODB_URI) {
  if (!uri) throw new Error('MONGODB_URI is required');
  if (mongoose.connection.readyState !== 1) await mongoose.connect(uri);
  if (!jobIndexPromise) jobIndexPromise = Job.createIndexes().catch(error => { jobIndexPromise = undefined; throw error; });
  await jobIndexPromise;
  return mongoose.connection;
}

const port = Number(process.env.PORT || 5000);
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  let httpServer;
  let stopping = false;
  const shutdown = signal => {
    if (stopping) return;
    stopping = true;
    console.info(JSON.stringify({ level: 'info', event: 'shutdown_started', signal }));
    const closeDatabase = () => mongoose.disconnect().finally(() => { process.exitCode = 0; });
    if (httpServer) httpServer.close(closeDatabase);
    else closeDatabase();
    setTimeout(() => { console.error(JSON.stringify({ level: 'error', event: 'shutdown_timeout' })); process.exit(1); }, 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  connectDatabase(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/dev_hire')
    .then(() => { httpServer = createApp().listen(port, () => console.info(JSON.stringify({ level: 'info', event: 'server_started', port }))); })
    .catch(error => { console.error(JSON.stringify({ level: 'fatal', event: 'database_startup_failed', message: error.message })); process.exitCode = 1; });
}
