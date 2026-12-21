import 'dotenv/config';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { User, Profile } from '../src/models.js';
import { findOrCreateGoogleUser } from '../src/auth.js';

const databaseName = `dev_hire_identity_test_${randomUUID().replaceAll('-', '')}`;
const base = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017';
if (!/^mongodb:\/\/127\.0\.0\.1:27017\/?$/.test(base)) throw new Error('Identity tests require a local MongoDB service');

before(async () => {
  await mongoose.connect(`${base.replace(/\/$/, '')}/${databaseName}`);
  await User.createIndexes();
  await Profile.createIndexes();
});
after(async () => {
  if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('verified Google identity creates USER and profile once', async () => {
  const google = { id: 'google-101', displayName: 'Test Candidate', emails: [{ value: 'Candidate@Example.com' }], _json: { email_verified: true } };
  const first = await findOrCreateGoogleUser(google);
  const second = await findOrCreateGoogleUser(google);
  assert.equal(first.accountRole, 'USER');
  assert.equal(first.email, 'candidate@example.com');
  assert.equal(first.id, second.id);
  assert.equal(await User.countDocuments(), 1);
  assert.equal(await Profile.countDocuments({ userId: first.id }), 1);
});

test('unverified identity is refused', async () => {
  const result = await findOrCreateGoogleUser({ id: 'google-102', emails: [{ value: 'unverified@example.com' }], _json: { email_verified: false } });
  assert.equal(result, false);
  assert.equal(await User.countDocuments(), 1);
});

test('suspended user cannot sign in again', async () => {
  await User.updateOne({ googleSubject: 'google-101' }, { accountStatus: 'SUSPENDED' });
  const result = await findOrCreateGoogleUser({ id: 'google-101', emails: [{ value: 'candidate@example.com' }], _json: { email_verified: true } });
  assert.equal(result, false);
});

test('same email with a different Google subject cannot take over an account', async () => {
  await assert.rejects(() => findOrCreateGoogleUser({ id: 'google-103', emails: [{ value: 'candidate@example.com' }], _json: { email_verified: true } }), { code: 11000 });
  assert.equal(await User.countDocuments(), 1);
});
