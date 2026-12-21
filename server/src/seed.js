import 'dotenv/config';
import mongoose from 'mongoose';
import { User, Job } from './models.js';

if (process.env.NODE_ENV === 'production') throw new Error('Demo seed is disabled in production');
try {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/dev_hire');
  const hirer = await User.findOneAndUpdate({ email: 'demo-hirer@dev-hire.example' },
    { $set: { displayName: 'DEV-HIRE Demo', isHirer: true } }, { upsert: true, new: true });
  const jobs = [
    { title: 'Frontend Engineer', description: 'Build thoughtful interfaces for product teams.', location: 'Remote · India', workplace: 'REMOTE', employmentType: 'FULL_TIME', skills: ['React', 'TypeScript'] },
    { title: 'Node.js Developer', description: 'Build dependable APIs and services.', location: 'Pune, India', workplace: 'ONSITE', employmentType: 'FULL_TIME', skills: ['Node.js', 'MongoDB'] }
  ];
  for (const item of jobs) await Job.findOneAndUpdate({ hirerId: hirer.id, title: item.title },
    { $set: { ...item, hirerId: hirer.id, status: 'PUBLISHED' } }, { upsert: true });
  console.log('Demo jobs are ready');
} catch (error) { console.error('Seed failed:', error.message); process.exitCode = 1; }
finally { await mongoose.disconnect(); }
