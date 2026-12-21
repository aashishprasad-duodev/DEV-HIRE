import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import mongoose from 'mongoose';

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json());
app.use(morgan('dev'));

const jobSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true }, description: String, location: String,
  workplace: { type: String, enum: ['REMOTE', 'HYBRID', 'ONSITE'], default: 'REMOTE' },
  employmentType: { type: String, default: 'FULL_TIME' }, skills: [String],
  hirerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, status: { type: String, default: 'PUBLISHED' }
}, { timestamps: true });
const Job = mongoose.model('Job', jobSchema);
const userSchema = new mongoose.Schema({ googleSubject: { type: String, unique: true, sparse: true }, email: { type: String, unique: true }, displayName: String, avatarUrl: String, accountRole: { type: String, enum: ['USER', 'ADMIN'], default: 'USER' }, isHirer: { type: Boolean, default: false }, accountStatus: { type: String, default: 'ACTIVE' } }, { timestamps: true });
const User = mongoose.model('User', userSchema);
const applicationSchema = new mongoose.Schema({ jobId: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', required: true }, applicantId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, resumeUrl: String, coverNote: String, status: { type: String, default: 'SUBMITTED' } }, { timestamps: true });
applicationSchema.index({ jobId: 1, applicantId: 1 }, { unique: true });
const Application = mongoose.model('Application', applicationSchema);

app.get('/api/health', (_req, res) => res.json({ service: 'DEV-HIRE API', status: 'ok' }));
app.get('/api/jobs', async (req, res, next) => { try {
  const filter = { status: 'PUBLISHED', ...(req.query.q ? { $or: [{ title: new RegExp(req.query.q, 'i') }, { location: new RegExp(req.query.q, 'i') }] } : {}) };
  res.json(await Job.find(filter).sort({ createdAt: -1 }).limit(50));
} catch (e) { next(e); } });
app.post('/api/jobs', async (req, res, next) => { try { res.status(201).json(await Job.create(req.body)); } catch (e) { next(e); } });
app.get('/api/users/:id', async (req, res, next) => { try { res.json(await User.findById(req.params.id)); } catch (e) { next(e); } });
app.post('/api/applications', async (req, res, next) => { try { res.status(201).json(await Application.create(req.body)); } catch (e) { next(e); } });
app.get('/api/applications/:applicantId', async (req, res, next) => { try { res.json(await Application.find({ applicantId: req.params.applicantId }).populate('jobId').sort({ createdAt: -1 })); } catch (e) { next(e); } });
app.patch('/api/applications/:id/status', async (req, res, next) => { try { res.json(await Application.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true })); } catch (e) { next(e); } });
app.get('/api/admin/overview', async (_req, res, next) => { try { res.json({ users: await User.countDocuments(), jobs: await Job.countDocuments(), applications: await Application.countDocuments(), publishedJobs: await Job.countDocuments({ status: 'PUBLISHED' }) }); } catch (e) { next(e); } });
app.use((err, _req, res, _next) => res.status(500).json({ message: err.message }));

const port = process.env.PORT || 5000;
mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/dev_hire')
  .then(() => app.listen(port, () => console.log(`DEV-HIRE API running on ${port}`)))
  .catch(err => { console.error('MongoDB connection failed:', err.message); app.listen(port, () => console.log(`DEV-HIRE API running without DB on ${port}`)); });
