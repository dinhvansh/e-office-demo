// Run from backend with node --env-file=tests/.env.test.example scripts/ai-builder-rehearsal.cjs
require('ts-node/register/transpile-only');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { compileManifest, diffManifest } = require('../src/modules/applications/manifest');
const { SyntheticGateway } = require('../src/modules/ai/syntheticGateway');
const { starter, starters } = require('../../frontend/features/applications/model/templates');
const { analyse, previewChanges } = require('../../frontend/features/applications/model/assistant');

async function main() {
  const purpose = 'APP_SCHEMA_SUGGEST.v1';
  const scope = { actor: 1, tenant: 1, app: 'demo', environment: 'TEST', role: 'BUILDER', allowed: [purpose] };
  const cases = { PAYMENT: 'Thanh toán tiền thuê xe', TRAVEL: 'Theo dõi vé máy bay công tác', PURCHASE: 'Theo dõi đề nghị mua hàng' };
  let checked = 0;
  for (const template of starters) {
    const base = starter(template.code, template.name, template);
    const compiled = compileManifest(base);
    const draft = { ...scope, version: 1, manifest: compiled.manifest };
    for (const [scenario, brief] of Object.entries(cases)) {
      const { options } = analyse(brief, base.entities[0]);
      for (let mask = 1; mask < 2 ** options.length; mask++) {
        const fields = options.filter((_, i) => mask & (1 << i)).map(item => item.field);
        const { next, error } = previewChanges(base, base.entities[0], fields);
        assert.equal(error, undefined);
        const result = compileManifest(next);
        assert.equal(diffManifest(compiled.manifest, result.manifest).compatible, true);
        assert.equal(analyse(brief, result.manifest.entities[0]).options.length, options.length - fields.length);
        const gateway = new SyntheticGateway([{
          enabled: true, id: 'local', region: 'local', dataClass: 'synthetic', retention: 'none', purposes: [purpose],
          generateStructured: async () => ({ schema: 'add-fields.v1', fields: fields.map(field => field.key), usage: { input: 0, output: 0 } }),
        }]);
        const proposal = await gateway.propose(scope, draft, { operationId: randomUUID(), hash: compiled.hash,
          entity: base.entities[0].key, version: 1, purpose, scenario });
        assert.equal(result.hash, proposal.hash);
        checked++;
      }
    }
  }
  assert.equal(checked, 23);
  console.log('Compatible UI and synthetic gateway variants with matching compiler hashes:', checked);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
