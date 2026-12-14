# 09 — Work item / PR handover template
Copy into each issue or PR. Do not mark unknown fields as passed.

## Scope
- Work ID, title, owner, branch, baseline SHA:
- User problem and measurable outcome:
- In scope / out of scope:
- Current route/component and intended route/component:
- Applicable rule IDs (06), domain AGENTS, design system reference:
- Security invariants and risk classification:
- Does this change visual language? If yes, approval/evidence:
- Does this change API/DB/workflow/signing? If yes, stop frontend-only scope and create separate ADR/PR.

## Impact map
| Layer | Before | After | Preserved invariant | Verification |
|---|---|---|---|---|
| Route/deep link | | | | |
| UI/components | | | | |
| Query/API/DTO | | | | |
| State/validation | | | | |
| Roles/tenant | | | | |
| Feature flags | | | | |
| Runtime/artifact | | | | |
| Build/CSS/test paths | | | | |

## Implementation
- [ ] Inspect git, baseline, existing rules and tests.
- [ ] Record current behavior and affected consumers.
- [ ] Write or identify characterization test.
- [ ] Extract one responsibility; preserve contract.
- [ ] Update imports/build/CSS scan/source-string test paths.
- [ ] Verify no accidental new dependency or public route.
- [ ] Remove old code only when no consumers remain.
- [ ] Update docs and migration ledger.

## Acceptance
| Test | SHA/environment/command | PASS / FAIL / NOT RUN | Evidence |
|---|---|---|---|
| Baseline tests | | | |
| Lint | | | |
| Typecheck | | | |
| Build | | | |
| Focused Playwright | | | |
| Permission/tenant negative | | | |
| Responsive/keyboard | | | |
| CI/CD gate | | | |
| User UAT | | | |

## Handover
- Changes made, decisions and rationale:
- Remaining debt, known defects, risks, blocked checks:
- Rollback (commit revert / prior image; no destructive migration):
- Reviewer and approval status:
- Next scoped work item; never claim it is already implemented.

## Migration ledger initial entries
| ID | Source | Destination | State |
|---|---|---|---|
| F-001 | requests/create/page.tsx | features/requests/{pages,components,hooks,api,model} | Implemented, tests pending |
| F-002 | document-types/[id]/configure/page.tsx | features/form-builder and configuration composition | Planned |
| F-003 | workflows/[id]/configure/page.tsx | features/workflows | Planned |
| F-004 | lib/api.ts + auth-provider transport | agreed core/api adapter | Inventory pending |
| F-005 | dashboard layout + sidebarItems | approved shell/navigation | Design approval pending |
