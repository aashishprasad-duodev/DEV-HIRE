import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import mongoose from 'mongoose';
import { Job } from './models.js';
import { configureAuth } from './auth.js';

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));
configureAuth(app);

app.get('/api/health', (_req, res) => res.json({ service: 'DEV-HIRE API', status: mongoose.connection.readyState === 1 ? 'ok' : 'unavailable' }));
app.get('/api/jobs', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const filter = { status: 'PUBLISHED' };
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [{ title: new RegExp(escaped, 'i') }, { location: new RegExp(escaped, 'i') }];
    }
    const jobs = await Job.find(filter).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ data: jobs, count: jobs.length });
  } catch (error) { next(error); }
});
app.use('/api', (_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found' } }));
app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error' } });
});

const port = Number(process.env.PORT || 5000);
mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/dev_hire')
  .then(() => app.listen(port, () => console.log(`DEV-HIRE API running on ${port}`)))
  .catch(error => { console.error('MongoDB connection failed:', error.message); process.exitCode = 1; });
