# Dynamic Form implementation status and handoff

Date: 2026-09-01

Repository: `dinhvansh/e-office-demo`

Baseline before the feature: `main@a3b1e364df34eada03223042c54900128b496417`

Status: `WORK IN PROGRESS / SAFE DEVELOPMENT SNAPSHOT / NOT PRODUCTION READY`

This document records the implementation state committed so development can resume later. It does not replace the approved architecture specification or declare the feature complete.

## Executive summary

The repository contains an end-to-end technical foundation for Dynamic Form, DOCX/PDF generation, release-scoped Form Workflow Plan conditions and configurable ERP integration. The current Docker demo can expose the Admin Configuration Studio and User Form intake through feature flags.

The implementation is intentionally incomplete. The latest UI work completed Builder UX Checkpoint 1 only. Real row/slot layout persistence, typed visibility rules, generated DOCX scaffolds and signature anchors remain future checkpoints. Production Payment Request and Epicor business configuration also remain deliberately unseeded.

## Implemented

### Data and release foundation

- Additive tenant-aware Prisma models and five ordered migrations for releases, Form definitions/versions, Form instances, DOCX generation, Form Workflow Plans, ERP integration and reference data.
- Atomic current-release publication, immutable published dependencies, deterministic manifests/hashes and optimistic `lock_version` concurrency.
- Canonical four-zone snapshot: `user_input`, `computed`, `references`, `system_context`.
- Draft revision, release migration preview/apply and attachment lineage policies.

### Form schema and runtime

- Typed schema compiler, validation, computed dependencies and circular-dependency rejection.
- Admin Form Builder and side-effect-free preview backed by the real compiler/evaluator.
- User create/save/resume, reference selection, attachment staging, Preview/Official generation, materialization, cancellation and correction revision paths.
- Backend rejects unknown keys and recalculates computed/reference/system data.

### Builder UX Checkpoint 1

- Three-zone desktop Builder and mobile `Thành phần / Thiết kế / Cấu hình` workspace.
- Full-sheet visual canvas with sections, scalar fields, repeating tables and computed fields.
- Add a field directly to the selected section and open its properties immediately.
- Immediate scalar-field editing with debounced autosave and visible save state.
- Duplicate, delete and eight-second Undo action.
- Properties grouped into `Chung`, `Kiểm tra`, `Nâng cao`.
- In-page `Xem như người dùng` mode instead of a detached preview dialog.
- Dedicated repeating-table editor and configurable column labels/limits.
- Mobile viewport verified without horizontal page overflow; floating navigation/feedback controls are hidden in focused Form workspaces so they do not cover the sheet.

### DOCX/PDF and Core materialization

- Hardened DOCX ZIP validation and placeholder parsing.
- Form-first binding, Template-first draft generation and release-pinned sample preview.
- Deterministic Preview/Official generation keys, LibreOffice conversion profile, artifact verification and reconciliation.
- Transaction-aware numbering, ACL snapshot and draft-package primitives.
- Materialization creates source PDF version `0` and prepares a draft sign package only.
- Existing Core submit remains responsible for Runtime activation; first successful signature remains responsible for `document_versions` version `1`.

### Condition plan

- Canonical implementation follows Revision 5: Condition belongs to a release-scoped Form Workflow Plan.
- Typed nested `AND/OR`, `IF_YES/IF_NO`, compatible operands and repeating-row predicates are compiled and evaluated against the locked canonical Form snapshot before Runtime activation.
- The selected blocks are flattened into the existing linear Workflow structure.
- Runtime V2 stores no Condition, branch, gateway or token state and keeps existing Step/Block/Parallel plus `ALL/ANY/MINIMUM_N` semantics.
- Feature flag: `FORM_WORKFLOW_CONDITIONS_ENABLED`.

This is an intentional deviation from Revision 4, which placed `CONDITION` state inside Runtime V2. Resume work from the canonical Revision 5 documents/code unless the business explicitly reverses that decision.

### ERP foundation

- Versioned connections/mappings, configurable create/lookup/PDF-upload steps and external-reference storage.
- Supports `EPICOR_ID`, `PO_NUMBER`, `ERP_DOCUMENT_NUMBER` and custom reference keys without hard-coded response columns.
- Required-reference reconciliation, mismatch protection and `UNKNOWN_COMMIT` lookup-before-create behavior.
- No production Epicor credential, endpoint or Payment Request accounting rule is included.

## Not implemented / next checkpoints

### Checkpoint 2 — real layout contract

- Persist real rows/slots rather than relying only on `section.columns` and `field.width`.
- Add compiler, API, renderer and backward-compatibility handling for existing schemas.
- Verify desktop/tablet/mobile layout and DOCX mapping implications.

### Checkpoint 3 — visibility logic

- Typed field/section visibility AST with nested `AND/OR`.
- Backend evaluation and dependency validation.
- Explicit hidden-required semantics and a usable Builder Logic tab.

### Checkpoint 4 — DOCX scaffold workflow

- Generate a DOCX scaffold containing mapped placeholders from the configured Form.
- Admin downloads it, formats it in Word and uploads it back.
- Preserve Admin formatting, auto-map known placeholders and show diagnostics/PDF preview.

### Checkpoint 5 — signature anchors

- Place semantic signature anchors in DOCX, map them to Workflow signing steps and extract PDF coordinates.
- Prepopulate the draft sign package while retaining mandatory User review/adjustment before submit.

### Production/business gaps

- Confirm all open Finance/BA rules listed in the main specification.
- Supply real Epicor sandbox/API/auth/idempotency/lookup and response contracts.
- Define ERP operator/maker-checker and notification recipients.
- Complete isolated UAT and the rollback/drain runbook before enabling flags for production.

## Feature flags

All new capabilities default to OFF:

```text
DYNAMIC_FORMS_ENABLED
DOCX_TEMPLATE_ENABLED
FORM_WORKFLOW_CONDITIONS_ENABLED
ERP_INTEGRATION_ENABLED
```

When resuming locally, use an isolated database and mock/sandbox ERP. Do not point this unfinished snapshot at production Epicor.

## Resume guide

1. Re-read root/module `AGENTS.md`, the current code, migrations and tests; do not assume this snapshot stayed unchanged.
2. Read in order:
   - `docs/architecture/e-office-dynamic-form-docx-erp-development-spec.md`
   - `docs/architecture/dynamic-form-phase-0-impact-map.md`
   - `docs/architecture/dynamic-form-phase-1a-checkpoint.md`
   - `docs/architecture/dynamic-form-phases-2-4-checkpoint.md`
   - `docs/architecture/dynamic-form-uat-checklist.md`
3. Start with Checkpoint 2 only. Do not silently combine layout, visibility, DOCX scaffold and signature-anchor schema changes.
4. Preserve the protected Core invariants: materialization does not activate Runtime and does not create `document_versions` version `1`.
5. Keep upload-PDF, Workflow-without-Form-Plan, approval/signing and Final Artifact flows backward-compatible.

## Verification record

Before this snapshot, the implementation had passed the focused backend/isolated-PostgreSQL gates recorded in `dynamic-form-phases-2-4-checkpoint.md`, including the broad backend suite and all environment-gated PostgreSQL tests. Builder UX Checkpoint 1 additionally passed frontend lint/type-check, focused contract tests, production Docker build and desktop/mobile browser checks.

These results are historical evidence for the snapshot, not a substitute for rerunning relevant gates after future changes. Use `dynamic-form-uat-checklist.md` for the full manual acceptance path.
