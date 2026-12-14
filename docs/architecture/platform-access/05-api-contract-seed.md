# 05 — REST API seed and contract inventory
Status: source-derived subset, design-only. 8 operations verified against backend/src/modules/dynamicForms/dynamicFormsAdmin.routes.ts, dynamicFormsAdmin.controller.ts and dynamicFormCapabilities.routes.ts at 2cdb7b24e22a78d273014f3358c01c4a1a101516. Current API mount /api/v1. This is not a complete OpenAPI contract. Output schemas are minimum projections based on controller/frontend use; full service DTOs, errors, ownership/status and pagination need characterization tests. No CLI/MCP operation enabled, including createDraft; existing auth is not scoped external access.
 
| Operation | Method/path | Existing requirement | Notes |
|---|---|---|---|
| platform.getCapabilities | GET /dynamic-form-capabilities | authenticated actor | 200 |
| requests.listAvailableTypes | GET /form-instances/available-document-types | documents:create + dynamic forms enabled + applicable instance/type policy | 200 |
| requests.createDraft | POST /form-instances | documents:create + dynamic forms enabled + applicable instance/type policy | 201 |
| requests.getDraft | GET /form-instances/{id} | documents:create + dynamic forms enabled + applicable instance/type policy | 200 |
| requests.saveDraft | PUT /form-instances/{id}/data | documents:create + dynamic forms enabled + applicable instance/type policy | 200 |
| requests.validateDraft | POST /form-instances/{id}/validate | documents:create + dynamic forms enabled + applicable instance/type policy | 200 |
| requests.generateDocument | POST /form-instances/{id}/generate | documents:create + dynamic forms enabled + applicable instance/type policy | 202 |
| requests.materialize | POST /form-instances/{id}/materialize | documents:create + dynamic forms enabled + applicable instance/type policy | 201 |
 
Additional current form routes (inventory only): reference-data lookup q/cursor/limit; generation-runs list and PDF binary/ETag; retry generation; workflow-plan-resolution read (separate permission); attachments list/upload/withdraw; cancel; release-migrations; revisions. Document type release get/create/update/validate/publish/clone, form/schema/plan/template routes remain governed by existing permission catalog. Do not expose all routes automatically.
 
Next: enumerate every route from actual router tree, trace auth/permission/service scope, validate input and complete response/error schemas against source and tests, compare pagination/downloads/side effects, validate full OpenAPI with pinned tooling, add contract tests and operation registry drift checks. Security and scoped credential gates before SDK/CLI/MCP. Existing error envelopes mixed; do not invent universal behavior. For writes, current idempotency keys only where controller actually expects them; createDraft does not have a documented idempotency contract, so no automated retry or activation.
