import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

test('demo manager receives the baseline User RBAC role for assigned tasks', () => {
  const seed = fs.readFileSync(path.join(process.cwd(), 'scripts/seed-demo-internal-users.js'), 'utf8');
  const manager = seed.slice(seed.indexOf("email: 'manager@acme.local'"), seed.indexOf("email: 'staff.it@acme.local'"));

  assert.match(manager, /role: 'user'/);
  assert.match(manager, /roleName: 'User'/);
  assert.doesNotMatch(manager, /roleName: 'Manager'/);
});
