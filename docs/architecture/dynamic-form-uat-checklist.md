# Dynamic Form / DOCX / Form Workflow Plan / ERP UAT checklist

Date: 2026-08-27. Target baseline: `main@a3b1e364df34eada03223042c54900128b496417` plus the uncommitted implementation worktree.

This checklist is for an isolated UAT environment. Do not point it at production Epicor or the primary development database.

## Environment gate

1. Create a fresh PostgreSQL database and run all migrations. The verified migration count is 51.
2. Run API and outbox worker with:

   ```text
   DYNAMIC_FORMS_ENABLED=true
   DOCX_TEMPLATE_ENABLED=true
   FORM_WORKFLOW_CONDITIONS_ENABLED=true
   ERP_INTEGRATION_ENABLED=true
   ```

3. Configure `LIBREOFFICE_BIN` to a working headless LibreOffice executable.
4. Build the frontend with `NEXT_PUBLIC_API_BASE_URL` pointing to the isolated API `/api/v1` URL.
5. Use a mock/sandbox generic REST ERP connection. Do not enter production credentials or invent Payment Request accounting rules.
6. Confirm `GET /api/v1/dynamic-form-capabilities` returns all four capabilities as `true` for the authenticated tester.

## Admin golden path

1. Open **Loại văn bản → Cấu hình nghiệp vụ**.
2. Create a Form Schema with scalar, money, reference, computed and one-level repeating-row fields.
3. Save and compile. Verify unknown keys, invalid formulas and circular dependencies are rejected.
4. Upload a safe DOCX containing scalar and repeating-row placeholders; bind it to stable field keys.
5. In **Preview dữ liệu mẫu**, select the pinned Release and generate a watermarked PDF. Verify invalid JSON and invalid required fields are rejected without creating a Form Instance or outbox event.
6. Create/clone a Release, pin Form, Template and the existing base Workflow.
7. Configure a Form Workflow Plan Condition with nested `AND/OR`, `IF_YES`, `IF_NO` and a common suffix. Test TRUE and FALSE fixtures.
8. Configure a mock ERP mapping and response references such as `EPICOR_ID`, `PO_NUMBER`, `ERP_DOCUMENT_NUMBER` and one custom key. Mark only the fixture-required references as required.
9. Publish the Release atomically. Verify the previous current Release becomes Retired and the published dependencies are immutable.

## User golden path

1. Open `/requests/create`, choose the published Document Type and create a Form draft.
2. Save valid data, reload and confirm optimistic-lock conflict protection with a stale browser tab.
3. Select ERP-owned reference data; confirm the browser sends only the external key and the backend returns the canonical label/hash snapshot.
4. Upload a CLEAN attachment and verify its explicit copy policy.
5. Generate Preview, then Official PDF. Verify Preview is watermarked and cannot be materialized.
6. Materialize the Official PDF. Verify:
   - exactly one Document is created under repeated idempotent calls;
   - a draft sign package is prepared;
   - Runtime has not started;
   - no `document_versions` version 1 exists yet.
7. Review signer positions and submit using the existing Core command.
8. Verify the resolved linear Workflow matches the Condition evidence and only the selected blocks create tasks.
9. Complete approval/signing. Verify the first signature creates version 1 and the Final Artifact remains immutable.

## Revision and release migration

1. Reject/cancel a materialized request using an allowed Core state, then create a correction revision.
2. Verify the old instance, PDF, Document and Workflow history remain immutable.
3. Preview migration of a DRAFT pinned to an older Release. Review added/dropped/required fields and attachment blockers.
4. Apply migration to the current Published Release. Verify canonical data is recalculated and stale Preview runs are superseded.

## ERP and recovery

1. Complete a document with the mock ERP enabled. Verify create, required-reference persistence and Final PDF upload are separate steps.
2. Repeat the event and confirm no duplicate external document or reference is created.
3. Return HTTP 2xx without a required reference. Verify `RECONCILIATION_REQUIRED`, not blind create retry.
4. Simulate timeout/reset after create. Verify `UNKNOWN_COMMIT` performs lookup before any new create.
5. Simulate Final PDF upload failure. Retry only the upload step using saved external references.
6. Check `/integration-sync-records/diagnostics` as an authorized Operator and verify only counts/ages are returned, never raw ERP responses or reference values.

## Rollback gate

1. Turn the four flags OFF.
2. Confirm new frontend entry points/tabs disappear or show a disabled state.
3. Confirm direct calls to Form, DOCX and Condition routes return their stable disabled errors.
4. Confirm upload PDF, existing Workflow Runtime, signing and Final Artifact flows continue normally.
5. Confirm durable new-capability events remain pending/paused and resume after flags are restored.

## Acceptance evidence to capture

- Release ID/hash and pinned dependency IDs/hashes.
- Form Instance ID, lock version and canonical data hash.
- Preview/Official generation run IDs and PDF hashes.
- Form Workflow Plan version/hash, result evidence and resolved block IDs.
- Document/sign request/runtime IDs and `document_versions` sequence.
- ERP sync/step IDs, mapping version and external-reference keys (mask values as classified).
- Screenshots for Admin Studio, User Form, resolved Workflow evidence and ERP status.
