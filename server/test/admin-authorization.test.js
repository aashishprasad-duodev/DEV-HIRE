import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import { createAdminRouter } from '../src/admin-router.js';

const protectedRequests = [
  ['GET', '/api/admin/overview'],
  ['GET', '/api/admin/users'],
  ['PATCH', '/api/admin/users/507f1f77bcf86cd799439011'],
  ['GET', '/api/admin/jobs'],
  ['PATCH', '/api/admin/jobs/507f1f77bcf86cd799439011'],
  ['GET', '/api/admin/reports'],
  ['PATCH', '/api/admin/reports/507f1f77bcf86cd799439011'],
  ['GET', '/api/admin/audit']
];

test('admin API rejects anonymous, applicant, hirer, and suspended accounts before route handlers', async t => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (req.headers['x-test-account']) {
      const [accountRole, accountStatus, isHirer] = req.headers['x-test-account'].split(':');
      req.user = { id: '507f1f77bcf86cd799439099', accountRole, accountStatus, isHirer: isHirer === 'true' };
    }
    next();
  });
  app.use(createAdminRouter());
  const server = createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;

  for (const [method, path] of protectedRequests) {
    for (const scenario of [
      { label: 'anonymous', header: undefined, expected: 401 },
      { label: 'applicant', header: 'USER:ACTIVE:false', expected: 403 },
      { label: 'hirer', header: 'USER:ACTIVE:true', expected: 403 },
      { label: 'suspended administrator', header: 'ADMIN:SUSPENDED:false', expected: 401 }
    ]) {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: { ...(scenario.header ? { 'x-test-account': scenario.header } : {}), ...(method === 'PATCH' ? { 'content-type': 'application/json' } : {}) },
        ...(method === 'PATCH' ? { body: JSON.stringify({ accountStatus: 'SUSPENDED', status: 'REMOVED' }) } : {})
      });
      assert.equal(response.status, scenario.expected, `${scenario.label} ${method} ${path}`);
    }
  }
});
