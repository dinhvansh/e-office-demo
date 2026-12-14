import assert from 'node:assert/strict';

export function checkGraph(packages, ids) {
  const byId = new Map(packages.map(p => [p.id, p]));
  const expected = Array.from({ length: 19 }, (_, i) => 'EX' + String(i).padStart(2, '0'));
  assert.deepEqual(packages.map(p => p.id).sort(), expected, 'Expected EX00 through EX18 exactly once');
  assert.deepEqual(packages.flatMap(p => p.featureIds).sort(), [...ids].sort(), 'Assign each feature exactly once');
  const done = new Set();
  function visit(id, stack) {
    if (done.has(id)) return;
    const p = byId.get(id);
    assert.ok(p, 'Unknown dependency ' + id);
    assert.ok(!stack.includes(id), 'Cycle ' + [...stack, id].join(' -> '));
    assert.ok(Array.isArray(p.dependsOn) && Array.isArray(p.featureIds), id);
    assert.equal(new Set(p.dependsOn).size, p.dependsOn.length, 'Repeated prerequisite ' + id);
    for (const list of [p.dependsOn, p.featureIds]) {
      assert.equal(list.length === 0, id === 'EX00', 'Only EX00 is a root and checkpoint: ' + id);
    }
    for (const dep of p.dependsOn) visit(dep, [...stack, id]);
    done.add(id);
  }
  for (const id of expected) visit(id, []);
}

export function checkHandbook(packages, markdown) {
  const rows = markdown.split(/\r?\n/).filter(line => /^\| EX\d+ /.test(line))
    .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));
  const expected = packages.map(p => [p.id, p.dependsOn.join(', ') || 'None',
    p.featureIds.join(', ') || 'Checkpoint', p.scope, p.exitGate]);
  assert.deepEqual(rows, expected, 'Execution handbook and JSON disagree');
}

export function checkCards(register, matrix, read) {
  assert.equal(matrix.total, register.items.length);
  const cards = new Map(matrix.items.map(c => [c.id, c]));
  const sections = new Map();
  for (let i = 0; i < 12; i++) {
    const spec = 'feature-specs/M' + i + '.md';
    for (const block of read(spec).replaceAll('\r\n', '\n').split(/^## /m).slice(1)) {
      const [heading, ...lines] = block.trim().split('\n');
      const id = heading.split(' — ')[0];
      assert.ok(!sections.has(id), 'Duplicate Markdown card ' + id);
      sections.set(id, { spec, heading, lines });
    }
  }
  assert.deepEqual([...sections.keys()].sort(), register.items.map(r => r.id).sort());
  for (const r of register.items) {
    const c = cards.get(r.id);
    const section = sections.get(r.id);
    assert.equal(c.milestone, r.milestone, r.id);
    assert.equal(c.spec, 'feature-specs/' + r.milestone + '.md', r.id);
    assert.equal(section.spec, c.spec, r.id);
    assert.equal(section.heading, r.id + ' — ' + r.title, r.id);
    const delivery = r.id.startsWith('K')
      ? 'Linked to ' + r.parents.join(', ') + '; ' + r.priority + '; no automatic scope expansion.'
      : 'Implement within ' + r.milestone + ' exit gate; follow existing module contracts.';
    assert.deepEqual(section.lines, [
      '- Actor / surface: ' + c.actor + ' / ' + c.surface + '.',
      '- Functional contract: ' + c.behavior + '.',
      '- Authorization and invariant: ' + c.policy + '.',
      '- Acceptance: ' + c.acceptance + '.',
      '- Delivery: ' + delivery + ' Status: draft, not accepted.',
    ], 'Work card drift ' + r.id);
  }
}
