import assert from "node:assert/strict";
import test from "node:test";
import { compileReferenceSourceConfig, parseReferenceDataPage, readAllowlistedPath } from "../src/modules/dynamicForms/referenceData.compiler";

const connectionConfig = {
  reference_data: {
    ERP_VENDOR: {
      operation: { method: "GET", path: "/vendors", timeout_ms: 5_000 },
      items_path: "$.result.items",
      key_path: "$.vendorCode",
      label_path: "$.vendorName",
      active_path: "$.active",
      updated_at_path: "$.updatedAt",
      attributes: [{ key: "currency", source: "$.currency" }],
      pagination: { mode: "PAGE", page_param: "page", size_param: "pageSize", page_size: 2, max_pages: 5, has_more_path: "$.result.hasMore" },
      max_age_seconds: 3_600,
    },
  },
};

test("Reference-data compiler and parser are deterministic and keep only allowlisted values", () => {
  const compiled = compileReferenceSourceConfig(connectionConfig, "ERP_VENDOR");
  assert.equal(compiled.config_hash, compileReferenceSourceConfig(structuredClone(connectionConfig), "ERP_VENDOR").config_hash);
  const parsed = parseReferenceDataPage({ result: { hasMore: false, items: [{ vendorCode: "V001", vendorName: "Vendor One", active: true, updatedAt: "2026-08-27T00:00:00.000Z", currency: "VND", secret: "must-not-persist" }] } }, compiled);
  assert.equal(parsed.has_more, false);
  assert.deepEqual(parsed.items[0].attributes, { currency: "VND" });
  assert.equal("secret" in parsed.items[0].attributes, false);
  assert.match(parsed.items[0].value_hash, /^[a-f0-9]{64}$/);
});

test("Reference-data compiler rejects unsafe paths/config and parser rejects duplicate or malformed keys", () => {
  assert.throws(() => compileReferenceSourceConfig({ reference_data: { ERP_VENDOR: { ...connectionConfig.reference_data.ERP_VENDOR, operation: { method: "GET", path: "https://evil.example/vendors" } } } }, "ERP_VENDOR"), (error: unknown) => (error as { code?: string }).code === "REFERENCE_DATA_CONFIG_INVALID");
  assert.throws(() => compileReferenceSourceConfig(connectionConfig, "vendor"), (error: unknown) => (error as { code?: string }).code === "REFERENCE_DATA_SOURCE_INVALID");
  assert.throws(() => readAllowlistedPath({}, "$.__proto__.polluted"), (error: unknown) => (error as { code?: string }).code === "REFERENCE_DATA_CONFIG_INVALID");
  const compiled = compileReferenceSourceConfig(connectionConfig, "ERP_VENDOR");
  assert.throws(() => parseReferenceDataPage({ result: { hasMore: false, items: [{ vendorCode: "V1", vendorName: "One", active: true }, { vendorCode: "V1", vendorName: "Duplicate", active: true }] } }, compiled), (error: unknown) => (error as { code?: string }).code === "REFERENCE_DATA_RESPONSE_INVALID");
});
