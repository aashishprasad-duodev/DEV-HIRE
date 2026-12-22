import mongoose from 'mongoose';
import { createApp } from '../server/src/server.js';

const app = createApp();
let connectionPromise;

async function ensureDatabase() {
  if (mongoose.connection.readyState === 1) return;
  if (!connectionPromise) {
    connectionPromise = mongoose.connect(process.env.MONGODB_URI)
      .catch(error => {
        connectionPromise = undefined;
        throw error;
      });
  }
  await connectionPromise;
}

export default async function handler(req, res) {
  try {
    await ensureDatabase();
    return app(req, res);
  } catch (error) {
    const requestId = req.headers['x-vercel-id'] || 'unknown';
    console.error(JSON.stringify({ level: 'error', event: 'database_request_unavailable', requestId, message: error.message }));
    res.setHeader('X-Request-Id', requestId);
    return res.status(503).json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Database service is temporarily unavailable' } });
  }
}
