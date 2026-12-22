import { Job } from './models.js';
import { duplicateJobKey, findDuplicateJob } from './job-duplicates.js';

export async function upsertDemoJobs(hirerId, jobs) {
  for (const item of jobs) {
    const duplicateKey = duplicateJobKey(item);
    const existing = await findDuplicateJob({ hirerId, key: duplicateKey });
    const values = { ...item, hirerId, duplicateKey, status: 'PUBLISHED', publishedAt: new Date() };
    if (existing) await Job.updateOne({ _id: existing._id }, { $set: values }, { runValidators: true });
    else await Job.findOneAndUpdate({ hirerId, duplicateKey }, { $set: values }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
  }
}
