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
const base = 'backend/src/';
for (const name of readdirSync(path.join(root, base), { recursive: true })) {
  if (!name.endsWith('.routes.ts')) continue;
  const file = base + name.split(path.sep).join('/');
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
  // Inspect each call, including multiple registrations on a single line.
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      const first = node.arguments[0];
      if (/^(get|post|put|patch|delete|head|options)$/.test(method) &&
          first && ts.isStringLiteralLike(first) && first.text.startsWith('/')) {
        const router = node.expression.expression.getText(source);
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
console.log('PASS:', found.length, 'literal route registrations match source. No runtime authorization claim.');
