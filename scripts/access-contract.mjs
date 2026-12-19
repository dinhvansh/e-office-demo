import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const read = name => JSON.parse(readFileSync(new URL('../docs/architecture/platform-access/' + name, import.meta.url)));
export const registry = read('capabilities.v1.json');
const seed = read('openapi-existing-seed.v0.json');
const approved = [
  ['identity.getCurrentUser', 'GET', '/auth/me', 'identity:read', 'whoami', null],
  ['platform.getCapabilities', 'GET', '/dynamic-form-capabilities', 'capabilities:read', 'capabilities list', 'eoffice_capabilities_list'],
  ['requests.listAvailableTypes', 'GET', '/form-instances/available-document-types', 'requests:catalog:read', 'requests types', 'eoffice_request_types_list'],
  ['requests.createDraft', 'POST', '/form-instances', 'requests:draft:create', 'requests create-draft', null],
];
const empty = { type: 'object', properties: {}, additionalProperties: false };
export function verifyRegistry(rows, spec = registry) {
  assert.equal(spec.schemaVersion, 1);
  assert.equal(spec.status, 'design-only');
  assert.equal(spec.defaultExposure, 'deny');
  assert.equal(spec.apiBasePath, '/api/v1');
  assert.equal(spec.operations.length, approved.length);
  assert.deepEqual(spec.explicitlyExcluded, ['approve', 'reject', 'sign', 'publish', 'activate', 'provision',
    'manage-roles', 'read-secrets', 'arbitrary-http', 'arbitrary-sql', 'arbitrary-shell']);
  const ids = new Set();
  for (const op of spec.operations) {
    assert.ok(!ids.has(op.operationId), 'Duplicate operation');
    ids.add(op.operationId);
    const expected = approved.find(a => a[0] === op.operationId);
    assert.ok(expected, 'Unreviewed operation');
    assert.deepEqual([op.operationId, op.method, op.path, op.proposedScope, op.channels.cli, op.channels.mcp], expected);
    assert.deepEqual(Object.keys(op.channels).sort(), ['cli', 'mcp']);
    assert.equal(op.enabled, false);
    const write = op.method === 'POST';
    assert.equal(op.effect, write ? 'write-draft' : 'read');
    const form = op.path.startsWith('/form-instances');
    assert.equal(op.existingPermission, form ? 'documents:create + dynamic forms enabled' : 'authenticated actor');
    assert.deepEqual(op.inputSchema, write ? { ...empty, required: ['document_type_id'],
      properties: { document_type_id: { type: 'integer', minimum: 1 } } } : empty);
    const matches = rows.filter(r => r.mountedPath === spec.apiBasePath + op.path && r.method === op.method);
    assert.equal(matches.length, 1, op.path);
    assert.equal(matches[0].file, op.source);
    assert.deepEqual(matches[0].permissionHints, form ? ['documents:create'] : []);
    assert.equal(matches[0].externalExposure, 'not-approved');
  }
}
const identity = { type: 'object', required: ['success','data'], properties: { success: { const: true },
  data: { type: 'object', required: ['user','tenant'], properties: Object.fromEntries(['user','tenant'].map(key =>
    [key, { type: 'object', required: ['id'], properties: { id: { type: 'integer', minimum: 1 } } }])) } } };
export function inventoryDocument(rows) {
  verifyRegistry(rows);
  const paths = {}, ids = new Set();
  for (const row of rows) {
    const path = row.mountedPath.replace(/:(\w+)(?:\([^)]*\))?/g, '{$1}');
    const method = row.method.toLowerCase();
    const relative = path.startsWith('/api/v1/') ? path.slice(7) : '';
    const existing = seed.paths[relative]?.[method];
    const reviewed = registry.operations.find(o => o.method === row.method && o.path === relative);
    if (existing && reviewed) assert.equal(existing.operationId, reviewed.operationId);
    const id = reviewed?.operationId ?? existing?.operationId ?? 'inventory.' + method + '.' +
      createHash('sha256').update(path).digest('hex').slice(0, 16);
    assert.ok(!ids.has(id) && !paths[path]?.[method], 'Duplicate path or operationId');
    ids.add(id);
    const parameters = existing?.parameters ?? Array.from(path.matchAll(/\{(\w+)\}/g), m => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
    const responses = existing?.responses ?? (id === 'identity.getCurrentUser' ?
      { 200: { description: 'Minimum identity projection', content: { 'application/json': { schema: identity } } } } : {});
    (paths[path] ??= {})[method] = { ...existing, operationId: id, parameters, 'x-source': row.file,
      'x-permission-hints': row.permissionHints, 'x-exposure': 'disabled-for-cli-mcp',
      'x-contract-status': existing || reviewed ? 'minimum-projection' : 'inventory-only',
      ...(reviewed && { security: [{ bearerAuth: [] }] }),
      responses: { ...responses, default: { description: 'Uncharacterized response. Inspect the Core controller.' } } };
  }
  for (const [path, methods] of Object.entries(seed.paths)) for (const method of Object.keys(methods))
    assert.equal(paths['/api/v1' + path]?.[method]?.operationId, methods[method].operationId);
  return { openapi: '3.1.0', info: { title: 'E-Office route inventory', version: '1.0.0' }, components: seed.components, paths };
}
