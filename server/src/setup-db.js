import 'dotenv/config';
import mongoose from 'mongoose';
import { models } from './models.js';

try {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/dev_hire');
  for (const model of models) {
    await model.createCollection();
    await model.createIndexes();
    console.log(`Ready: ${model.collection.collectionName}`);
  }
} catch (error) {
  console.error('Database setup failed:', error.message);
  process.exitCode = 1;
} finally { await mongoose.disconnect(); }
