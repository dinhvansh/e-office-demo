import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

test('demo contract workflow and document type are linked in both directions', () => {
  const seed = fs.readFileSync(
    path.join(process.cwd(), 'scripts/seed-workflows-simple.js'),
    'utf8',
  );

  assert.match(seed, /code: 'HOP_DONG'/);
  assert.match(seed, /data: \{ document_type_id: contractDocumentType\.id \}/);
  assert.match(seed, /data: \{ default_workflow_id: workflow3\.id \}/);
  assert.match(seed, /prisma\.\$transaction\(\[/);
});
