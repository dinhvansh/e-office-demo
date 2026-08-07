import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

test('workflow navigation lists reusable templates and excludes document snapshots', () => {
  const repository = fs.readFileSync(
    path.join(process.cwd(), 'src/modules/workflows/workflows.repository.ts'),
    'utf8',
  );

  assert.match(
    repository,
    /where: \{ tenant_id: tenantId, is_template: true, created_for_doc: null \}/,
  );
});
