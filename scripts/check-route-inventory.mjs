import { inventoryDocument, registry } from './access-contract.mjs';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Runs after the existing backend npm ci. No application code is executed.
const root = fileURLToPath(new URL('../', import.meta.url));
const ts = createRequire(new URL('../backend/package.json', import.meta.url))('typescript');
const read = file => readFileSync(path.join(root, file), 'utf8');
const inventory = [1, 2].flatMap(i => {
  const part = JSON.parse(read('docs/architecture/platform-access/route-inventory.part' + i + '.json'));
  for (const entry of part.files) {
    const count = part.routes.filter(r => r.file === entry.file).length;
    assert.equal(entry.matchedRoutes, count, entry.file);
  }
  return part.routes;
});
const found = [];
const mounts = read('backend/src/router/v1.ts').replace(/\s+/g, '');
const guarded = new Set();
const base = 'backend/src/';
for (const name of readdirSync(path.join(root, base), { recursive: true })) {
  if (!name.endsWith('.routes.ts')) continue;
  const file = base + name.split(path.sep).join('/');
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
  const guards = new Map();
  // Inspect each call, including multiple registrations on a single line.
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      const first = node.arguments[0];
      const alias = node.expression.expression.getText(source);
      if (method === 'use' && first && ts.isIdentifier(first)) {
        guards.set(alias, [...(guards.get(alias) ?? []), first.text]);
      }
      if (/^(get|post|put|patch|delete|head|options)$/.test(method) &&
          first && ts.isStringLiteralLike(first) && first.text.startsWith('/')) {
        const router = node.expression.expression.getText(source);
        const op = registry.operations.find(o => o.source === file && o.method === method.toUpperCase() &&
          inventory.some(r => r.file === file && r.router === router && r.localPath === first.text &&
            r.method === o.method && r.mountedPath === registry.apiBasePath + o.path));
        if (op) {
          const prefix = first.text === '/' ? op.path : op.path.slice(0, -first.text.length);
          assert.ok(mounts.includes('v1Router.use("' + prefix + '",' + router + ');'), 'Check mount ' + op.path);
          const middleware = node.arguments.slice(1, -1).map(arg => arg.getText(source).replace(/\s+/g, ''));
          const expected = op.path.startsWith('/form-instances')
            ? ['authGuard', 'requireDynamicFormsEnabled', 'requirePermission("documents","create")'] : ['authGuard'];
          assert.deepEqual([...(guards.get(router) ?? []), ...middleware], expected, 'Check guards ' + op.path);
          guarded.add(op.operationId);
        }
        found.push([file, router, method.toUpperCase(), first.getText(source).slice(1, -1)]);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
const keys = rows => rows.map(row => JSON.stringify(row)).sort();
const expected = inventory.map(r => [r.file, r.router, r.method, r.localPath]);
assert.deepEqual(keys(found), keys(expected), 'Refresh literal route inventory and review access changes');
assert.equal(guarded.size, registry.operations.length, 'Missing route guard evidence');
const document = inventoryDocument(inventory);
if (process.argv.includes('--openapi')) process.stdout.write(JSON.stringify(document, null, 2) + '\n');
else console.log('PASS:', found.length, 'literal route registrations match source. No runtime authorization claim.');
