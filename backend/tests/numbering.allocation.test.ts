import assert from "node:assert/strict";
import test from "node:test";
import { numberingRepository } from "../src/modules/numbering/numbering.repository";

test("number allocation locks the tenant rule and resets yearly", async () => {
  let row = { id: 4, tenant_id: 7, document_type_id: 9, pattern: "DOC-{YEAR}-{AUTO}", reset_yearly: true, last_number: 8, last_reset_year: 2025 };
  let locked = false;
  const db = {
    $queryRaw: async () => { locked = true; return [row]; },
    numbering_rules: {
      update: async ({ data }: any) => { row = { ...row, ...data }; return row; },
      findUniqueOrThrow: async () => ({ ...row, document_type: { code: "DOC" } }),
    },
  } as any;
  const result = await numberingRepository.incrementNumberWithClient(4, 7, 2026, db);
  assert.equal(locked, true);
  assert.equal(result.number, 1);
  assert.equal(row.last_reset_year, 2026);
  assert.equal(row.last_number, 1);
});

test("number allocation increments within the same year", async () => {
  let row = { id: 4, tenant_id: 7, document_type_id: 9, pattern: "DOC-{AUTO}", reset_yearly: true, last_number: 8, last_reset_year: 2026 };
  const db = {
    $queryRaw: async () => [row],
    numbering_rules: {
      update: async ({ data }: any) => { row = { ...row, ...data }; return row; },
      findUniqueOrThrow: async () => ({ ...row, document_type: { code: "DOC" } }),
    },
  } as any;
  const result = await numberingRepository.incrementNumberWithClient(4, 7, 2026, db);
  assert.equal(result.number, 9);
  assert.equal(row.last_number, 9);
});
