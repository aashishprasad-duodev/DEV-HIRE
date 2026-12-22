import express from 'express';
import mongoose from 'mongoose';
import { Application, AuditLog, Job, Report, User } from './models.js';
import { requireAdmin } from './auth.js';
import { ACTIVE_JOB_STATUSES, duplicateJobKey, findDuplicateJob, isDuplicateJobError } from './job-duplicates.js';

export function createAdminRouter() {
  const router = express.Router();
  const auditAdminAction = (req, action, entityType, entityId, metadata = {}) => AuditLog.create({ actorId: req.user.id, action, entityType, entityId, metadata });
  router.get('/api/admin/overview', requireAdmin, async (_req, res, next) => {
  try {
    const [users, activeJobs, applications, openReports, recentActions] = await Promise.all([
      User.countDocuments({ accountStatus: { $ne: 'DELETED' } }), Job.countDocuments({ status: 'PUBLISHED' }), Application.countDocuments(), Report.countDocuments({ status: { $in: ['OPEN', 'REVIEWING'] } }),
      AuditLog.find().sort({ createdAt: -1 }).limit(8).populate('actorId', 'displayName email').lean()
    ]);
    res.json({ data: { users, activeJobs, applications, openReports, recentActions } });
  } catch (error) { next(error); }
});
  router.get('/api/admin/users', requireAdmin, async (req, res, next) => {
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
  router.patch('/api/admin/users/:id', requireAdmin, async (req, res, next) => {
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
  router.get('/api/admin/jobs', requireAdmin, async (req, res, next) => {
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
  router.patch('/api/admin/jobs/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Moderation details must be a JSON object' } });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
    const changes = {};
    if (req.body.status !== undefined) {
      const status = String(req.body.status).toUpperCase();
      if (!['PUBLISHED','PAUSED','CLOSED','REMOVED'].includes(status)) return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Moderation status must be PUBLISHED, PAUSED, CLOSED, or REMOVED' } });
      changes.status = status;
      if (status === 'PUBLISHED') changes.publishedAt = new Date();
    }
    if (req.body.flagged !== undefined) {
      if (typeof req.body.flagged !== 'boolean') return res.status(400).json({ error: { code: 'INVALID_FLAG', message: 'Flagged must be true or false' } });
      changes.flagged = req.body.flagged;
    }
    if (!Object.keys(changes).length) return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Provide a moderation status or flag state' } });
    const job = await Job.findById(req.params.id);
    if (!job) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Job not found' } });
    Object.assign(job, changes);
    if (changes.status !== undefined) {
      if (ACTIVE_JOB_STATUSES.includes(job.status)) {
        job.duplicateKey = duplicateJobKey(job);
        if (await findDuplicateJob({ hirerId: job.hirerId, key: job.duplicateKey, excludeId: job._id })) return res.status(409).json({ error: { code: 'DUPLICATE_JOB', message: 'This job duplicates another active post from the same hirer' } });
      } else job.duplicateKey = undefined;
    }
    await job.save();
    const data = job.toObject();
    await auditAdminAction(req, 'JOB_MODERATED', 'Job', data._id, changes);
    res.json({ data });
  } catch (error) {
    if (isDuplicateJobError(error)) return res.status(409).json({ error: { code: 'DUPLICATE_JOB', message: 'This job duplicates another active post from the same hirer' } });
    next(error);
  }
});
  router.get('/api/admin/reports', requireAdmin, async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const filter = ['OPEN','REVIEWING','RESOLVED','DISMISSED'].includes(String(req.query.status || '').toUpperCase()) ? { status: String(req.query.status).toUpperCase() } : {};
    const [data, count] = await Promise.all([Report.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('reporterId', 'displayName email').populate('jobId', 'title status').lean(), Report.countDocuments(filter)]);
    res.json({ data, count, page, limit, pages: Math.ceil(count / limit) });
  } catch (error) { next(error); }
});
  router.patch('/api/admin/reports/:id', requireAdmin, async (req, res, next) => {
  try {
    if (!['REVIEWING','RESOLVED','DISMISSED'].includes(req.body.status)) return res.status(400).json({ error: { code: 'INVALID_STATUS', message: 'Invalid report status' } });
    const data = await Report.findByIdAndUpdate(req.params.id, { $set: { status: req.body.status, ...(req.body.status === 'RESOLVED' || req.body.status === 'DISMISSED' ? { resolvedBy: req.user.id, resolvedAt: new Date() } : {}) } }, { new: true, runValidators: true }).lean();
    if (!data) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Report not found' } });
    await auditAdminAction(req, 'REPORT_UPDATED', 'Report', data._id, { status: data.status });
    res.json({ data });
  } catch (error) { next(error); }
});
  router.get('/api/admin/audit', requireAdmin, async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));
    const [data, count] = await Promise.all([AuditLog.find().sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('actorId', 'displayName email').lean(), AuditLog.countDocuments()]);
    res.json({ data, count, page, limit, pages: Math.ceil(count / limit) });
  } catch (error) { next(error); }
});
  return router;
}
