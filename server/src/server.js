import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import mongoose from 'mongoose';
import { Application, ApplicationStatusHistory, AuditLog, Job, Notification, Profile, Report, User } from './models.js';
import { configureAuth, requireAdmin, requireUser } from './auth.js';

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));
configureAuth(app);
const auditAdminAction = (req, action, entityType, entityId, metadata = {}) => AuditLog.create({ actorId: req.user.id, action, entityType, entityId, metadata });

app.get('/api/health', (_req, res) => res.json({ service: 'DEV-HIRE API', status: mongoose.connection.readyState === 1 ? 'ok' : 'unavailable' }));
app.get('/api/admin/overview', requireAdmin, async (_req, res, next) => {
  try {
    const [users, activeJobs, applications, openReports, recentActions] = await Promise.all([
      User.countDocuments({ accountStatus: { $ne: 'DELETED' } }), Job.countDocuments({ status: 'PUBLISHED' }), Application.countDocuments(), Report.countDocuments({ status: { $in: ['OPEN', 'REVIEWING'] } }),
      AuditLog.find().sort({ createdAt: -1 }).limit(8).populate('actorId', 'displayName email').lean()
    ]);
    res.json({ data: { users, activeJobs, applications, openReports, recentActions } });
  } catch (error) { next(error); }
});
app.get('/api/admin/users', requireAdmin, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const filter = {};
    if (q) { const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); filter.$or = [{ displayName: new RegExp(escaped, 'i') }, { email: new RegExp(escaped, 'i') }]; }
    if (['ACTIVE','SUSPENDED','DELETED'].includes(String(req.query.status || '').toUpperCase())) filter.accountStatus = String(req.query.status).toUpperCase();
    const [data, count] = await Promise.all([User.find(filter).select('displayName email avatarUrl accountRole isHirer accountStatus createdAt').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), User.countDocuments(filter)]);
    res.json({ data, count, page, limit, pages: Math.ceil(count / limit) });
  } catch (error) { next(error); }
});
app.patch('/api/admin/users/:id', requireAdmin, async (req, res, next) => {
  try {
    const changes = {};
    if (req.body.accountStatus !== undefined && ['ACTIVE','SUSPENDED','DELETED'].includes(req.body.accountStatus)) changes.accountStatus = req.body.accountStatus;
    if (req.body.accountRole !== undefined && ['USER','ADMIN'].includes(req.body.accountRole)) changes.accountRole = req.body.accountRole;
    if (!Object.keys(changes).length) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Provide a valid account status or role' } });
    if (String(req.params.id) === String(req.user.id)) return res.status(400).json({ error: { code: 'SELF_CHANGE_BLOCKED', message: 'Use another administrator account to change your own access' } });
    const data = await User.findByIdAndUpdate(req.params.id, { $set: changes }, { new: true, runValidators: true }).select('displayName email avatarUrl accountRole isHirer accountStatus createdAt').lean();
    if (!data) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found' } });
    await auditAdminAction(req, 'USER_UPDATED', 'User', data._id, changes);
    res.json({ data });
  } catch (error) { next(error); }
});
app.get('/api/admin/jobs', requireAdmin, async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const filter = {};
    if (q) { const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); filter.$or = [{ title: new RegExp(escaped, 'i') }, { location: new RegExp(escaped, 'i') }]; }
    if (['DRAFT','PUBLISHED','PAUSED','CLOSED','REMOVED'].includes(String(req.query.status || '').toUpperCase())) filter.status = String(req.query.status).toUpperCase();
    const [data, count] = await Promise.all([Job.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('hirerId', 'displayName email').lean(), Job.countDocuments(filter)]);
    res.json({ data, count, page, limit, pages: Math.ceil(count / limit) });
  } catch (error) { next(error); }
});
app.patch('/api/admin/jobs/:id', requireAdmin, async (req, res, next) => {
  try {
    const changes = {};
    if (req.body.status !== undefined) {
      if (!['PUBLISHED','PAUSED','CLOSED','REMOVED'].includes(req.body.status)) return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Moderation status must be PUBLISHED, PAUSED, CLOSED, or REMOVED' } });
      changes.status = req.body.status;
      if (req.body.status === 'PUBLISHED') changes.publishedAt = new Date();
    }
    if (req.body.flagged !== undefined) {
      if (typeof req.body.flagged !== 'boolean') return res.status(400).json({ error: { code: 'INVALID_FLAG', message: 'Flagged must be true or false' } });
      changes.flagged = req.body.flagged;
    }
    if (!Object.keys(changes).length) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Provide a moderation status or flag state' } });
    const data = await Job.findByIdAndUpdate(req.params.id, { $set: changes }, { new: true, runValidators: true }).lean();
    if (!data) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
    await auditAdminAction(req, 'JOB_MODERATED', 'Job', data._id, changes);
    res.json({ data });
  } catch (error) { next(error); }
});
app.get('/api/admin/reports', requireAdmin, async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const filter = ['OPEN','REVIEWING','RESOLVED','DISMISSED'].includes(String(req.query.status || '').toUpperCase()) ? { status: String(req.query.status).toUpperCase() } : {};
    const [data, count] = await Promise.all([Report.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('reporterId', 'displayName email').populate('jobId', 'title status').lean(), Report.countDocuments(filter)]);
    res.json({ data, count, page, limit, pages: Math.ceil(count / limit) });
  } catch (error) { next(error); }
});
app.patch('/api/admin/reports/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!['REVIEWING','RESOLVED','DISMISSED'].includes(req.body.status)) return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Invalid report status' } });
    const data = await Report.findByIdAndUpdate(req.params.id, { $set: { status: req.body.status, ...(req.body.status === 'RESOLVED' || req.body.status === 'DISMISSED' ? { resolvedBy: req.user.id, resolvedAt: new Date() } : {}) } }, { new: true, runValidators: true }).lean();
    if (!data) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Report not found' } });
    await auditAdminAction(req, 'REPORT_UPDATED', 'Report', data._id, { status: data.status });
    res.json({ data });
  } catch (error) { next(error); }
});
app.get('/api/admin/audit', requireAdmin, async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const [data, count] = await Promise.all([AuditLog.find().sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('actorId', 'displayName email').lean(), AuditLog.countDocuments()]);
    res.json({ data, count, page, limit, pages: Math.ceil(count / limit) });
  } catch (error) { next(error); }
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
app.get('/api/jobs/:id', async (req, res, next) => {
  try {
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
  const input = {};
  for (const field of jobFields) if (body[field] !== undefined) input[field] = body[field];
  if (!partial && (!input.title || !input.description || !input.location || !input.workplace || !input.employmentType)) throw Object.assign(new Error('Title, description, location, workplace, and employment type are required'), { status: 400 });
  if (input.title && (typeof input.title !== 'string' || input.title.trim().length > 120)) throw Object.assign(new Error('Title must be 120 characters or fewer'), { status: 400 });
  if (input.description && (typeof input.description !== 'string' || input.description.trim().length > 10000)) throw Object.assign(new Error('Description must be 10,000 characters or fewer'), { status: 400 });
  if (input.skills !== undefined && (!Array.isArray(input.skills) || input.skills.length > 30 || input.skills.some(skill => typeof skill !== 'string' || skill.length > 40))) throw Object.assign(new Error('Skills must be a list of up to 30 short labels'), { status: 400 });
  for (const field of ['salaryMin', 'salaryMax', 'experienceYears']) if (input[field] !== undefined && (!Number.isFinite(Number(input[field])) || Number(input[field]) < 0)) throw Object.assign(new Error(`${field} must be a non-negative number`), { status: 400 });
  if (input.salaryMin != null && input.salaryMax != null && Number(input.salaryMin) > Number(input.salaryMax)) throw Object.assign(new Error('Minimum salary cannot exceed maximum salary'), { status: 400 });
  if (input.workplace && !['REMOTE', 'HYBRID', 'ONSITE'].includes(input.workplace)) throw Object.assign(new Error('Invalid workplace'), { status: 400 });
  if (input.employmentType && !['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERNSHIP'].includes(input.employmentType)) throw Object.assign(new Error('Invalid employment type'), { status: 400 });
  if (input.applicationDeadline && Number.isNaN(Date.parse(input.applicationDeadline))) throw Object.assign(new Error('Invalid application deadline'), { status: 400 });
  if (input.title) input.title = input.title.trim();
  if (input.location) input.location = input.location.trim();
  return input;
}
app.get('/api/jobs/mine', requireUser, async (req, res, next) => {
  try { const data = await Job.find({ hirerId: req.user.id, status: { $ne: 'REMOVED' } }).sort({ updatedAt: -1 }).lean(); res.json({ data, count: data.length }); }
  catch (error) { next(error); }
});
app.post('/api/jobs', requireUser, async (req, res, next) => {
  try {
    const input = jobInput(req.body);
    const status = req.body.status || 'DRAFT';
    if (!['DRAFT', 'PUBLISHED'].includes(status)) return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'New jobs can start as DRAFT or PUBLISHED' } });
    const data = await Job.create({ ...input, hirerId: req.user.id, status, ...(status === 'PUBLISHED' ? { publishedAt: new Date() } : {}) });
    await User.updateOne({ _id: req.user.id }, { isHirer: true });
    res.status(201).json({ data });
  } catch (error) { next(error); }
});
app.patch('/api/jobs/:id', requireUser, async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id);
    if (!job || String(job.hirerId) !== String(req.user.id)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
    const changes = jobInput(req.body, true);
    if (req.body.status !== undefined) {
      if (!['DRAFT', 'PUBLISHED', 'PAUSED', 'CLOSED'].includes(req.body.status)) return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Invalid job status' } });
      changes.status = req.body.status;
      if (req.body.status === 'PUBLISHED' && !job.publishedAt) changes.publishedAt = new Date();
    }
    Object.assign(job, changes); await job.save();
    res.json({ data: job });
  } catch (error) { next(error); }
});
app.delete('/api/jobs/:id', requireUser, async (req, res, next) => {
  try {
    const job = await Job.findById(req.params.id);
    if (!job || String(job.hirerId) !== String(req.user.id)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
    if (job.status !== 'DRAFT') return res.status(409).json({ error: { code: 'JOB_NOT_DRAFT', message: 'Only draft jobs can be deleted; close published jobs instead' } });
    await job.deleteOne(); res.json({ data: { deleted: true } });
  } catch (error) { next(error); }
});
app.use('/api', (_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } }));
app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(error.status || 500).json({ error: { code: error.status ? 'INVALID_INPUT' : 'INTERNAL_ERROR', message: error.status ? error.message : 'Unexpected server error' } });
});

const port = Number(process.env.PORT || 5000);
mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/dev_hire')
  .then(() => app.listen(port, () => console.log(`DEV-HIRE API running on ${port}`)))
  .catch(error => { console.error('MongoDB connection failed:', error.message); process.exitCode = 1; });
