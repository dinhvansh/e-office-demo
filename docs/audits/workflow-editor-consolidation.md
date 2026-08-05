# Workflow editor consolidation analysis

## Scope and method

This is an analysis of HYG-002 only. No editor, runtime, API, schema, or test was changed.

`code-review-graph` 2.3.7 was built at the repository root on 2026-08-05. The full build completed in 24.66 seconds and reported 1,038 files, 4,840 nodes, and 53,325 edges. Its local SQLite artifact is `.code-review-graph/graph.db` (about 60 MB). The artifact is already ignored by its own local `.code-review-graph/.gitignore` and does not appear in Git status.

Graph results were checked against the Next.js route tree, static imports, navigation calls, API mutations, and Playwright source. Graph importers are intentionally zero for both pages because Next.js App Router discovers `page.tsx` files by filesystem route rather than through TypeScript imports.

## 1. Two editors and current roles

| Editor | Path and route | Classification | Current role |
| --- | --- | --- | --- |
| Dashboard modal editor | `frontend/app/(dashboard)/workflows/page.tsx` → `/workflows` | Active secondary editor | Lists workflows; opens modal to rename/edit basic details; opens a step-management modal that adds, deletes, and reorders steps. It also owns the three-choice create entry point. |
| Runtime V2 wizard | `frontend/app/(dashboard)/workflows/[id]/configure/page.tsx` → `/workflows/[id]/configure` | Active primary editor | Three-step configuration flow: information, typed Runtime V2 step design, then review/activation. It creates/edits/deletes typed steps, validates assignments, and controls activation. |

Neither editor is confirmed dead or merely legacy-but-unreachable. The Dashboard's `createDraftWorkflow` creates a draft through `POST /workflows` then navigates to `/workflows/{id}/configure`; this makes the wizard the primary post-create editor. However, Dashboard action handlers still open modal edit/manage-step UI, so it remains a reachable secondary editor.

## 2. Route and caller map

```text
/workflows
  ├─ Create choice → create draft → POST /workflows → /workflows/{id}/configure
  ├─ Edit action → Dashboard workflow modal → PUT /workflows/{id}
  ├─ Manage steps/card keyboard action → Dashboard step modal
  │    ├─ POST /workflows/{id}/steps
  │    ├─ DELETE /workflows/steps/{stepId}
  │    └─ POST /workflows/{id}/steps/reorder
  └─ Preview/list actions → WorkflowPreview / WorkflowListFlowSummary

/workflows/{id}/configure
  ├─ Information tab → PUT /workflows/{id}
  ├─ Flow-design tab → POST/PUT/DELETE workflow steps
  └─ Review tab → activate workflow with PUT /workflows/{id}
```

The route map in `docs/generated/frontend-routes.md` confirms both App Router routes. Static navigation is confirmed by Dashboard `router.push(`/workflows/${workflowId}/configure`)`. No feature flag was found around either route or editor. Both use `useAuth().fetchJson`, React Query, and the same `/workflows` resource family.

## 3. Dependency graph

### Dashboard modal editor

Graph: 25 direct imports, 21 changed nodes, and a depth-two impact result of 100 shown nodes across 60 additional files (the result was truncated from 1,578 graph nodes). Its direct dependencies include `auth-provider`, `i18n-provider`, React Query, dialog/confirm/select UI, `WorkflowListFlowSummary`, `WorkflowPreview`, and `workflow-runtime-ux`.

The large graph blast radius is partly shared UI/provider fan-out, not evidence that all 60 files must change. The minimal file set for an implementation decision is:

1. `frontend/app/(dashboard)/workflows/page.tsx`
2. `frontend/app/(dashboard)/workflows/[id]/configure/page.tsx`
3. `frontend/lib/workflow-runtime-ux.ts`
4. `frontend/components/workflow/WorkflowPreview.tsx`
5. `frontend/components/workflow/WorkflowListFlowSummary.tsx`
6. `frontend/tests/approval-mode-ui.spec.ts`
7. `frontend/tests/workflow-list-flow.spec.ts`
8. `frontend/tests/uat-workflow-configuration.spec.ts`

### Runtime V2 wizard

Graph: 12 direct imports and no static importers/tests recorded. Its direct dependencies are narrower: `auth-provider`, React Query, standard form UI, toast, Next navigation, and `workflow-runtime-ux`. The zero importers/tests result is a graph limitation for filesystem routes and test-to-file association; it must not be interpreted as unused.

Its route ownership, Runtime V2 types, active navigation from the Dashboard, and production route build are the decisive evidence that it is active.

## 4. Shared and duplicated responsibilities

| Concern | Shared | Duplicated / divergent |
| --- | --- | --- |
| API client/auth | `useAuth().fetchJson` | No shared editor command layer |
| Cache | React Query workflow keys | Both invalidate workflow/list state independently |
| Runtime type labels | `workflow-runtime-ux` | Dashboard also carries local display/legacy assignment helpers |
| Basic template fields | Same `PUT /workflows/{id}` resource | Dashboard modal edits basic fields; wizard information tab edits fields and activation state |
| Step CRUD | Same workflow-step endpoints | Dashboard modal supports add/delete/reorder; wizard supports typed add/edit/delete and review validation |
| User workflow | Both are reachable from `/workflows` | Only wizard is reached immediately after draft creation; only Dashboard exposes modal reorder/manage actions |

The editors therefore overlap on template and step management but are not behaviorally identical.

## 5. Behavior differences that block a direct deletion

- The Dashboard preserves the product's three-choice create modal and creates a draft before routing to configuration.
- The wizard is explicit about four Runtime V2 step types and uses a three-step information/design/review-activate flow.
- Dashboard has active modal edit, manage-step, reorder, delete, toggle, card keyboard, and quick-preview behavior.
- Wizard has dirty-navigation confirmation, assignment validity checks, typed side-panel editing, preview/review, and activation gating.
- Dashboard displays historical/legacy-oriented labels such as `any_one` and `min_n`, while the current Runtime V2 policy is sequential `ALL`. Removing it needs an explicit policy for historical template display and migration of any still-reachable action.

## 6. Test coverage

- `frontend/tests/approval-mode-ui.spec.ts` verifies create/edit behavior and sequential-mode handling through `/workflows`.
- `frontend/tests/workflow-list-flow.spec.ts` verifies list rendering, previews, actions, edit behavior, step-type presentation, language, and responsive behavior.
- `frontend/tests/uat-workflow-configuration.spec.ts` is the UAT-level workflow configuration suite.
- `frontend/tests/workflow-preview-localization.spec.ts` covers workflow preview localization.
- Backend Runtime V2 contract/integration coverage remains relevant for API semantics but cannot prove UI consolidation safety on its own.

Graph `tests_for` returned zero for both pages; direct test source references prove coverage exists at route/behavior level rather than graph-linked function level.

## 7. Compatibility and blast-radius risks

### If the Dashboard editor is removed now

High risk. It owns reachable edit/manage/reorder/toggle actions and tests that currently target `/workflows`. Users would lose entry points unless each action is redirected or reproduced in the wizard. The graph estimates a broad UI/provider impact, while source confirms API and behavior migration work.

### If the wizard is removed now

High risk. Draft creation explicitly routes to it; it is the only dedicated Runtime V2 typed-step designer and activation review. Removal would discard the primary configuration path and violate the scoped Workflow Dashboard rules.

### If they are merged without a staged plan

Medium-to-high risk. The same endpoints are called with different validation, state, and UX rules. A direct visual merge could regress draft state, assignments, reorder semantics, keyboard paths, activation, or legacy display compatibility.

## 8. Recommendation

**Consolidate progressively; do not delete either editor yet.** Treat the Runtime V2 wizard as the intended primary editor because creation already routes there. Retain the Dashboard as a list/creation/preview surface while migrating each distinct Dashboard action intentionally.

Do not move routes or delete modal code until the target behavior matrix, action redirects, and Playwright coverage are agreed. The right first refactor is an additive compatibility phase, not a rename or a wholesale component move.

## 9. Small-PR plan

1. **PR1 — Behavior matrix and telemetry:** document every Dashboard action and its intended wizard destination; add targeted analytics or test assertions without removing UI.
2. **PR2 — Move basic edit entry:** route Dashboard “edit” to `/workflows/{id}/configure` information tab, while retaining manage/reorder controls.
3. **PR3 — Move/manage step behavior:** add any missing reorder/manage capability to the wizard or intentionally retire it after policy review; preserve Runtime V2 types and assignment validation.
4. **PR4 — Update tests and accessibility:** migrate `/workflows` modal expectations to list/navigation expectations; add wizard keyboard and responsive coverage.
5. **PR5 — Remove secondary modal code:** only after all actions have replacement routes, behavior tests pass, and no navigation references remain.

## 10. Required verification before any consolidation PR

- Frontend lint, typecheck, and production build.
- Focused Playwright suites: `approval-mode-ui`, `workflow-list-flow`, `uat-workflow-configuration`, and workflow-preview localization.
- Browser/manual checks for create choice, draft-to-wizard navigation, edit, step CRUD/reorder policy, activation, keyboard navigation, mobile layout, and back/dirty confirmation.
- API contract checks for `POST/PUT /workflows`, workflow step CRUD/reorder, and activation.
- Runtime V2 backend PostgreSQL integration tests whenever request payload or activation sequencing changes.
- `git diff --check`, route/reference scans, and code-map regeneration if paths or docs change.
