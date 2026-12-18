# EX12 · Application Studio

IN_PROGRESS · M6.01–12, dependent on EX11, EX06 and EX08. Baseline main b4fea299a743b3fa01d19a717d87c3eb2efd3035, clean and aligned before work.

## Impact map

The dashboard route /applications composes the existing DashboardHeaderPortal, list, dialog, studio panels and Radix tabs. Analogues are /document-types and the existing configuration screen. The application feature owns typed fetchJson adapters, tenant and actor isolated queries, local editable layout, presentation components and focused browser checks. Draft versions are distinct from immutable releases. Existing document-type configuration retains workflow, DOCX and ERP editing authority. No generic workflow engine, signing, online editor, connector calls, storage, schema or worker changes in this UI slice.

The authenticated catalog and app detail responses determine roles and environments. Owner and builder edit metadata, reviewer checks the exact saved digest and publisher confirms publication. Record users operate on the active projection and never preview production as another role. Synthetic preview must not write records or emit outbox intents. Import metadata and pasted values are untrusted. The server validates schema, lock versions, field permissions, references and release compatibility.

Verify creation, reorder and keyboard alternatives, mobile tabs, simulated visibility, dependency selection, read-only access, errors, stale edits, role changes, report and record behavior. Run typecheck, lint and Next Chromium at 360, 390, 430, 768, 1366, 1648 and 1920. Preserve the default-off release switch. Restore the route and navigation independently of persisted data if disabled.

## Verification evidence

The implementation contains the application catalog and isolated Studio route. Studio keeps draft editing local until an optimistic-lock PUT and separates review and publish commands. It supports metadata-only import/export, rollback draft preparation, data groups, conditional and computed fields, indexed and sensitive-field policy controls, dependency pinning, view/report/Kanban configuration, synthetic preview and owner membership controls. Preview does not write records.

Automated evidence on 2026-12-18 against a real Next server and Chromium with mocked /api/v1 transport:
- frontend/tests/application-studio.spec.ts passed 9/9 with one worker.
- Viewports exercised: 360x800, 390x844, 430x932, 768x1024, 1366x768, 1648x928 and 1920x1080.
- Covered keyboard and native drag reorder, stale draft preservation, role separation, dependency restrictions, grouped reports, master data creation, owner membership protection, invalid JSON import and exact code/lock preservation.
- Screenshots: docs/ux/evidence/application-studio/app-studio-390.png and docs/ux/evidence/application-studio/app-studio-1366.png.

The [integration rehearsal](Wave5-6-architecture.md#physical-storage-and-application-checks) covers authenticated HTTP, persistence, member assignment and live Chrome record creation and editing. Keep the switch off until deployment is separately authorized.
