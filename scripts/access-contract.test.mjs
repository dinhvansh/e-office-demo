import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inventoryDocument, registry, verifyRegistry } from './access-contract.mjs';

const rows = [1, 2].flatMap(i => JSON.parse(readFileSync(new URL(
  '../docs/architecture/platform-access/route-inventory.part' + i + '.json', import.meta.url))).routes);
test('registry rejects drift, activation, duplicate or newly introduced operations', () => {
  for (const mutation of [
    s => { s.operations[0].enabled = true; },
    s => { s.operations[0].channels.mcp = 'identity'; },
    s => { s.operations[1] = s.operations[0]; },
    s => { s.operations[0].operationId = 'arbitrary'; },
    s => { s.operations[2].inputSchema.additionalProperties = true; },
    s => { s.operations[3].effect = 'read'; },
    s => { s.operations[0].proposedScope = '*'; },
    s => { s.explicitlyExcluded.pop(); },
  ]) {
    const copy = structuredClone(registry);
    mutation(copy);
    assert.throws(() => verifyRegistry(rows, copy));
  }
});
test('stable operation IDs across route ordering, preserve seed constraints and no exposure', () => {
  const doc = inventoryDocument(rows);
  assert.deepEqual(doc, inventoryDocument([...rows].reverse()));
  const ops = Object.values(doc.paths).flatMap(methods => Object.values(methods));
  assert.equal(ops.length, rows.length);
  assert.equal(new Set(ops.map(o => o.operationId)).size, rows.length);
  assert.ok(ops.every(o => o['x-exposure'] === 'disabled-for-cli-mcp'));
  assert.equal(doc.paths['/api/v1/form-instances/{id}'].get.parameters[0].schema.minimum, 1);
  assert.throws(() => inventoryDocument([...rows, rows[0]]));
});
