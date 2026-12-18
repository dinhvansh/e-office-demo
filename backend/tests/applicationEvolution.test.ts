import { test } from "node:test";
import assert from "node:assert/strict";
import { compileManifest } from "../src/modules/applications/manifest";
import { rehearseEvolution, planProjectionBackfill } from "../src/modules/applications/evolution";

const before = compileManifest({ schemaVersion: "1.0", name: "Example", code: "DEMO", policyRef: "owner",
  entities: [{ key: "entry", fields: [{ key: "title", label: "Title", type: "TEXT", required: true },
    { key: "cost", label: "Cost", type: "MONEY", currency: "VND", indexed: true }] }], forms: [] }).manifest;
const sample = { entity: "entry", input: { title: "Only visible locally", cost: "9007199254740993.1200" } };

test("additive evolution is deterministic and never copies unindexed fields into projections", () => {
  const next = structuredClone(before);
  next.entities[0].fields.push({ key: "memo", type: "TEXT", label: "Memo" });
  const result = rehearseEvolution(before, next, [sample]);
  assert.equal(result.compatible, true);
  assert.equal(result.unchanged, 1);
  const expected = [{ field_key: "cost", decimal_value: "9007199254740993.12" }];
  for (let i = 0; i < 2; i++) assert.deepEqual(planProjectionBackfill(next, sample), expected);
  assert.equal(before.entities[0].fields.length, 2);
  assert.equal(sample.input.cost, "9007199254740993.1200");
});

test("rename cannot silently move data, invalid rows only report a safe index and code", () => {
  const next = structuredClone(before);
  next.entities[0].fields[0].key = "summary";
  assert.equal(rehearseEvolution(before, next, [sample]).checked, 0);
  const error = rehearseEvolution(before, before, [{ ...sample, input: { ...sample.input, cost: "invalid" } }]);
  assert.equal(error.compatible, false);
  assert.equal(error.failures[0].index, 0);
  assert.ok(!JSON.stringify(error).includes(sample.input.title));
  assert.throws(() => rehearseEvolution(before, before, Array(101).fill(sample)), { code: "APP_SAMPLE_LIMIT" });
});
