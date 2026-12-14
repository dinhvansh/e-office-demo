import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const text = p => fs.readFileSync(path.join(root, p), 'utf8');
const json = p => JSON.parse(text(p));
const product = 'docs/product/e-office-platform/';
const auth = 'docs/architecture/authorization-v2/';
const access = 'docs/architecture/platform-access/';
const road = text(product + '04-feature-milestones.md');
const register = json(product + 'feature-register.v1.json');
const original = [...road.matchAll(/^\| (M\d+\.\d+) \|/gm)].map(m => m[1]);
const gaps = [...road.matchAll(/^\| (K\d{2}) \|/gm)].map(m => m[1]);
const ids = register.items.map(x => x.id);
assert.equal(original.length, 133, 'Update count and approved roadmap/register together');
assert.equal(gaps.length, 20, 'Update approved gap inventory and register together');
assert.equal(ids.length, register.total);
assert.equal(new Set(ids).size, ids.length, 'Duplicate feature ID');
assert.deepEqual([...ids].sort(), [...original, ...gaps].sort(), 'Registry must match roadmap');
for (const entry of register.items) {
  assert.equal(entry.authorizationRequired, true, entry.id);
  if (entry.id.startsWith('K')) {
    assert.ok(entry.parents?.length && entry.acceptance && entry.priority, entry.id);
    for (const parent of entry.parents) assert.ok(original.includes(parent), 'Unknown parent: ' + parent);
  }
}
const perms = json(auth + 'current-permissions.json');
const catalog = [...text('backend/src/modules/roles/permission-catalog.ts').matchAll(/resource: "([^"]+)", action: "([^"]+)"/g)].map(m => m[1] + ':' + m[2]);
assert.equal(new Set(catalog).size, catalog.length);
assert.equal(perms.count, catalog.length);
assert.deepEqual([...perms.keys].sort(), [...catalog].sort(), 'Refresh permission snapshot and review access impact');
const roles = json(auth + 'target-role-profiles.json');
assert.equal(roles.defaultEffect, 'deny');
assert.ok(roles.profiles.every(x => x.enabled === false && x.requiresExplicitScope === true));
const capabilities = json(access + 'capabilities.v1.json');
assert.equal(capabilities.defaultExposure, 'deny');
assert.ok(capabilities.operations.every(x => x.enabled === false), 'Design-only registry may not enable exposure');
const openapi = json(access + 'openapi-existing-seed.v0.json');
const operations = Object.entries(openapi.paths).flatMap(([p, methods]) => Object.entries(methods).map(([method, operation]) => ({path:p, method:method.toUpperCase(), id:operation.operationId, exposure:operation['x-exposure']})));
assert.equal(new Set(operations.map(x=>x.id)).size, operations.length);
assert.ok(operations.every(x=>x.exposure==='disabled-for-cli-mcp'));
for (const op of capabilities.operations) {
  if (op.operationId === 'identity.getCurrentUser') continue; // identity output contract still pending
  assert.ok(operations.some(x=>x.id===op.operationId && x.path===op.path && x.method===op.method), 'Registry/API seed drift: ' + op.operationId);
}
const schema = json(product + 'application-metadata.v0.schema.json');
const example = json(product + 'examples/payment-request.v0.json');
assert.equal(example.schemaVersion, schema.properties.schemaVersion.const);
const entities = new Map(example.entities.map(e=>[e.key,e]));
assert.equal(entities.size, example.entities.length);
for (const e of example.entities) {
  assert.equal(new Set(e.fields.map(f=>f.key)).size,e.fields.length);
  for(const f of e.fields) if(f.referenceEntity) assert.ok(entities.has(f.referenceEntity));
}
for (const form of example.forms) {
  assert.ok(entities.has(form.entity));
  for (const section of form.sections) for (const field of section.fields) assert.ok(entities.get(form.entity).fields.some(f=>f.key===field));
}
console.log('PASS: planning register, permission snapshot, disabled access seeds and sample cross-references. Not runtime security, full JSON Schema or OpenAPI validation.');

const workCards = json(product + 'feature-specs/feature-spec-matrix.json');
assert.deepEqual(workCards.items.map(x=>x.id).sort(), [...ids].sort(), 'Work card IDs must match roadmap');
assert.ok(workCards.items.every(x=>x.actor && x.surface && x.behavior && x.policy && x.acceptance && x.status==='draft-not-approved'), 'Incomplete draft work card');
const routeParts = [json(access + 'route-inventory.part1.json'),json(access + 'route-inventory.part2.json')];
const routeFiles = routeParts.flatMap(x=>x.files.map(f=>f.file));
assert.equal(new Set(routeFiles).size, 26);
for (const part of routeParts) {
  assert.equal(part.matchedRoutes,part.routes.length);
  assert.ok(part.routes.every(x=>x.mountedPath && x.externalExposure==='not-approved'));
}
const routeKeys = routeParts.flatMap(x=>x.routes.map(r=>r.method+' '+r.mountedPath));
assert.equal(routeKeys.length,270);
console.log('PASS: 153 draft feature work cards and 270 static route registrations accounted for; not runtime verification.');

const { checkGraph, checkHandbook, checkCards } = await import('./preparation-contract.mjs');
const packages = json(product + 'execution/work-packages.v1.json').workPackages;
checkGraph(packages, ids);
checkHandbook(packages, text(product + 'execution/02-work-packages.md'));
checkCards(register, workCards, file => text(product + file));
console.log('PASS: 19 acyclic packages, unique assignment and Markdown parity for 153 cards.');
