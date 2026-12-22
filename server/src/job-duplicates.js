import { createHash } from 'node:crypto';
import { Job } from './models.js';

export const ACTIVE_JOB_STATUSES = ['DRAFT', 'PUBLISHED', 'PAUSED'];

function canonicalText(value) {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('en-US');
}

export function duplicateJobKey(job) {
  const identity = [
    canonicalText(job.title),
    canonicalText(job.description),
    canonicalText(job.location),
    canonicalText(job.workplace).toUpperCase(),
    canonicalText(job.employmentType).toUpperCase()
  ];
  return createHash('sha256').update(JSON.stringify(identity)).digest('hex');
}

export function isDuplicateJobError(error) {
  return error?.code === 11000 && (
    error?.keyPattern?.duplicateKey === 1 ||
    error?.message?.includes('unique_active_job_content_per_hirer')
  );
}

export async function findDuplicateJob({ hirerId, key, excludeId }) {
  const active = { hirerId, status: { $in: ACTIVE_JOB_STATUSES } };
  if (excludeId) active._id = { $ne: excludeId };

  const indexedMatch = await Job.findOne({ ...active, duplicateKey: key }).select('_id').lean();
  if (indexedMatch) return indexedMatch;

  // Jobs created before the unique key was introduced remain protected until they are edited.
  const legacyJobs = await Job.find({ ...active, $or: [{ duplicateKey: { $exists: false } }, { duplicateKey: null }] })
    .select('_id title description location workplace employmentType').lean();
  return legacyJobs.find(job => duplicateJobKey(job) === key) || null;
}
