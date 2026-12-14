# 05 — Phase 1A pilot
## Scope
Extract /requests/create from its App Router page into features/requests. Split typed API adapters, query/mutation hook and presentation. Keep URL, API payload, query key, capability gating, visible strings, layout, navigation and shared components unchanged. Add focused Playwright browser fixture tests.
## Why start here
Small entry point used by employee Golden Path; creates a reference structure without risky changes to the 3304-line Form Studio or 2352-line Workflow Studio. Those need characterization tests and controlled component extractions; intentionally not claimed complete.
## Evidence
Baseline remote HEAD e3951f3c519145b4792865d1e4c88c83bef1a4da. Source reviewed; no local checkout, no Node 24 environment or running authenticated browser available in this session. Tests authored but NOT RUN; GitHub Actions status for new commit must be checked independently. No UX screenshot claims, no live tenant/ERP writes, no main merge.
## Follow-up
Inventory real Axios/raw fetch call sites, map source-string contract tests to future component paths, capture baseline screens, then extract Form/Workflow Studio leaf components one at a time. Keep security work separate.
