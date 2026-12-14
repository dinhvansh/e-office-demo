import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { checkGraph, checkCards, checkHandbook } from './preparation-contract.mjs';

const read = file => readFileSync(new URL('../docs/product/e-office-platform/' + file, import.meta.url), 'utf8');
const register = JSON.parse(read('feature-register.v1.json'));
const matrix = JSON.parse(read('feature-specs/feature-spec-matrix.json'));
const ids = register.items.map(item => item.id);
const packages = JSON.parse(read('execution/work-packages.v1.json')).workPackages;

test('current documents agree', () => {
  checkGraph(packages, ids);
  checkHandbook(packages, read('execution/02-work-packages.md'));
  checkCards(register, matrix, read);
});
for (const [name, change, message] of [
  ['unknown dependency', p => p[1].dependsOn.push('EX99'), /Unknown dependency/],
  ['cycle', p => p[1].dependsOn.push('EX04'), /Cycle/],
  ['duplicate prerequisite', p => p[1].dependsOn.push('EX00'), /Repeated prerequisite/],
  ['orphan package', p => p[1].dependsOn = [], /Only EX00/],
  ['duplicate package', p => p[2].id = p[1].id, /Expected EX00/],
  ['duplicate assignment hiding a missing card', p => p[1].featureIds[0] = p[2].featureIds[0], /Assign each/],
]) {
  test('reject ' + name, () => {
    const copy = structuredClone(packages);
    change(copy);
    assert.throws(() => checkGraph(copy, ids), message);
  });
}
test('reject changed prerequisites in handbook', () => {
  const md = read('execution/02-work-packages.md').replace('| EX01 | EX00 |', '| EX01 | None |');
  assert.throws(() => checkHandbook(packages, md), /handbook/);
});
test('reject policy drift in a single card', () => {
  const copy = structuredClone(matrix);
  copy.items[0].policy += ' changed';
  assert.throws(() => checkCards(register, copy, read), /Work card drift/);
});

test('reject a Markdown card claiming acceptance without approval', () => {
  const changed = file => read(file).replace('Status: draft, not accepted.', 'Status: accepted.');
  assert.throws(() => checkCards(register, matrix, changed), /Work card drift M0\.01/);
});

test('reject changed deferred priority on a linked gap', () => {
  const changed = file => read(file).replace('Linked to M11.10; P3/deferred;', 'Linked to M11.10; P1;');
  assert.throws(() => checkCards(register, matrix, changed), /Work card drift K20/);
});
