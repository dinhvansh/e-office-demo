import assert from "node:assert/strict"; import test from "node:test";
import { validateReleaseSources, compileIntegrationMapping, parseExternalReferences, readMappedPath, renderIntegrationRequest } from "../src/modules/dynamicForms/integrationMapping.compiler";
test("ERP response mapping deterministically extracts Epicor and custom references", () => { const compiled = compileIntegrationMapping({ requestMapping: { amount: { from: "payment.total" } }, connectorContractVersion: "mock-v1", responseMapping: { references: [{ key: "EPICOR_ID", source: "$.result.sysRowId", required: true, canonical_target: "external_document_id" }, { key: "PO_NUMBER", source: "$.result.lines[0].poNum" }] } }); const refs = parseExternalReferences({ result: { sysRowId: "abc", lines: [{ poNum: 42 }] } }, compiled.references); assert.deepEqual(refs.map((item) => [item.key, item.value]), [["EPICOR_ID", "abc"], ["PO_NUMBER", "42"]]); assert.match(compiled.mappingHash, /^[a-f0-9]{64}$/); });
test("ERP response mapping rejects arbitrary paths, duplicate keys and missing required references", () => { assert.throws(() => readMappedPath({}, "$.__proto__.x")); assert.throws(() => compileIntegrationMapping({ requestMapping: {}, connectorContractVersion: "v1", responseMapping: { references: [{ key: "EPICOR_ID", source: "$.id" }, { key: "EPICOR_ID", source: "$.other" }] } })); const mapping = compileIntegrationMapping({ requestMapping: {}, connectorContractVersion: "v1", responseMapping: { references: [{ key: "EPICOR_ID", source: "$.id", required: true }] } }); assert.throws(() => parseExternalReferences({}, mapping.references), (error: unknown) => (error as { code?: string }).code === "INTEGRATION_REQUIRED_REFERENCE_MISSING"); });
test("ERP request mapping resolves canonical data, system context and pinned references", () => { const result = renderIntegrationRequest({ vendor: { from: "user_input.payment.vendor" }, amount: { from_form: "computed.payment.total" }, number: { from_system: "document.document_number" }, parent: { from_external_reference: "EPICOR_ID" }, kind: { constant: "PAYMENT" } }, { form: { user_input: { payment: { vendor: "V001" } }, computed: { payment: { total: 42 } } }, system: { document: { document_number: "PAY-001" } }, externalReferences: { EPICOR_ID: "abc" } }); assert.deepEqual(result, { vendor: "V001", amount: 42, number: "PAY-001", parent: "abc", kind: "PAYMENT" }); });

test("mapping compilation rejects invalid classifications, flags and forbidden paths before delivery", () => {
  const compile = (override: Record<string, unknown>) => compileIntegrationMapping({
    connectorContractVersion: "v1", requestMapping: {},
    responseMapping: { references: [{ key: "ERP_ID", source: "$.id", ...override }] },
  });
  for (const row of [{ required: "true" }, { primary: 1 }, { classification: "PUBLIC" },
    { canonical_target: "" }, { source: "$.constructor.id" }, { key: ["ERP_ID"] }]) {
    assert.throws(() => compile(row));
  }
  assert.equal(compile({}).references[0].classification, "OPERATOR_ONLY");
});

test("mapping lookup reads own properties only and rejects unsafe request paths", () => {
  const inherited = Object.create({ id: "inherited" });
  assert.equal(readMappedPath(inherited, "$.id"), undefined);
  const context = { form: inherited, system: {}, externalReferences: {} };
  assert.throws(() => renderIntegrationRequest({ from: "constructor.name" }, context));
  assert.equal(renderIntegrationRequest({ from: "id" }, context), undefined);
});

test("release sources match their canonical zone, declared outputs and exposed system fields", () => {
  const catalog = [{ key: "payment.amount", type: "MONEY" }, { key: "payment.total", type: "COMPUTED" },
    { key: "internal", type: "TEXT", read_only: true }, { key: "vendor", type: "REFERENCE", reference_source: "ERP_VENDOR" }];
  const validate = (source: unknown) => validateReleaseSources({ create: {}, upload: { items: [source] } }, catalog, [{ key: "ERP_ID" }]);
  assert.throws(() => validateReleaseSources({ create: { parent: { from_external_reference: "ERP_ID" } } },
    catalog, [{ key: "ERP_ID" }]), { code: "INTEGRATION_MAPPING_SOURCE_UNKNOWN" });
  for (const source of [{ from: "user_input.payment.amount" }, { from_form: "computed.payment.total" },
    { from: "references.vendor.key" }, { from_system: "document.id" }, { from_external_reference: "ERP_ID" }]) validate(source);
  for (const source of [{ from: "user_input.payment.unknown" }, { from_form: "user_input.payment.total" },
    { from: "computed.payment.amount" }, { from: "user_input.internal" }, { from: "references.vendor.secret" },
    { from_system: "document.tenant_id" }, { from_external_reference: "MISSING_ID" }]) {
    assert.throws(() => validate(source), { code: "INTEGRATION_MAPPING_SOURCE_UNKNOWN" });
  }
});
