# Frontend UI fidelity rules

These rules apply to all files under `frontend/`. More specific nested `AGENTS.md` files add domain rules and do not replace this contract.

## Mandatory UI source

- Read `../docs/ux/e-office-ui-design-system.md` before any frontend UI change.
- Treat the current shared primitives in `components/ui/`, dashboard shell in `app/(dashboard)/layout.tsx`, and browser evidence in `../docs/ux/evidence/` as the visual source of truth.
- When sources conflict, preserve business/security/accessibility invariants first, then shared primitives and verified route patterns. Report the conflict; do not silently choose a new style.

## No-invention rule

- Reuse the nearest analogous page and existing shared components before creating markup or variants.
- Do not introduce a new color, font, icon pack, radius/shadow/spacing scale, shell, sidebar, header, tab system, modal, toast, form control, animation language, or UI library without explicit user approval.
- Do not redesign adjacent screens, modernize legacy surfaces, or replace working visual patterns unless the task explicitly includes them.
- Legacy one-offs such as green active pagination, mixed gray/slate usage, `window.confirm`, custom modal overlays, auth glass/radial surfaces, dev-banner gradients, and feedback-button purple are not precedents for new dashboard features.
- If no approved pattern fits, document the gap and ask for direction before introducing a new visual pattern.

## Required implementation behavior

- Dashboard pages preserve the existing sidebar/header/content shell and use `DashboardHeaderPortal`.
- Workflow and canvas editors preserve the existing full-screen studio/wizard geometry. Dynamic Form and Condition extensions must look native to that studio, not like a second product.
- Use `Button`, `Input`, `Textarea`, select/combobox primitives, `Dialog`, `Badge`/`StatusTag`, async-state components, shared dropdowns, Sonner, and Lucide icons as applicable.
- Do not use browser-native date/time controls (`input type="date"`, `datetime-local`, or `time`) in product UI. Use the shared `DatePicker` and approved select/input primitives so locale, styling, keyboard behavior, and responsive layout stay consistent across browsers.
- Every data surface implements loading, success/data, empty, and error/retry states. Every mutation implements pending/disabled, success, and error feedback without double-submit.
- Render actions according to permissions. Never infer tenant, workflow route, condition result, signing method, or authorization from visual state.
- Preserve Vietnamese product terminology and existing label hierarchy. Do not rename tabs, steps, statuses, or primary actions for stylistic reasons.

## Dynamic Form/DOCX/Condition-specific rules

- Document Type and draft Release context must exist before rendering business configuration. Do not invent an orphan Form/Template/Workflow configuration route.
- Dynamic Field Condition is available only when the Designer has an explicit release/form-schema context; otherwise preserve the base Workflow editor.
- Condition uses the current Workflow Studio UI. Do not create a second workflow designer, BPMN canvas, or separate visual language.
- `If yes/If no` is plan-time configuration. User/runtime views show the resolved linear workflow and must not offer branch selection.
- Pre-submit assignee controls render only for resolved steps with `SELECT_BEFORE_SUBMIT`; `LOCKED` steps stay read-only. Do not present runtime reassignment as the same feature.
- DOCX Template controls presentation only. Do not put business formula editors into the template UI.

## Accessibility and responsive gates

- Icon-only controls need accessible names; fields need labels; status/error text needs semantic roles; focus must remain visible; dialogs must trap/restore focus; drag/reorder needs a keyboard/button fallback.
- Verify 360×800, 390×844, 430×932, 768×1024, 1366×768, 1648×928 and 1920×1080. No clipped CTA, hidden validation, accidental page overflow, or mobile bottom-nav overlap.
- Studio layouts collapse to tabs/drawers/ordered sections on mobile; do not squeeze three columns into a narrow viewport.

## Verification

- Before editing, identify the analogous route/components and affected async, permission, keyboard, and responsive states.
- Run frontend lint and typecheck plus focused Playwright coverage for changed behavior.
- For material visual changes, capture desktop and mobile evidence under `../docs/ux/evidence/` and compare against the approved shell/component language.
- Report every intentional visual deviation and its business justification. Unreported deviation is a defect.

## Frontend V2 migration (Phase 1)
- Before touching a frontend feature, read [Frontend V2 Engineering Rules](../docs/architecture/frontend-v2/06-engineering-rules.md), [Refactoring Cookbook](../docs/architecture/frontend-v2/07-refactoring-cookbook.md), and the applicable domain AGENTS. Use [work item template](../docs/architecture/frontend-v2/09-work-item-template.md).
- New/migrated code follows feature-first layering and rule IDs FE/UX/SEC-R/DEV. Existing UI fidelity contract above remains in force; proposed V2 visual designs do not supersede it until owner approval.
- Keep API/DB/authorization/workflow/signing contracts unchanged in structural PRs. Update CSS scanning and source-based test paths when moving files. Do not remove tests to satisfy refactor.
- Record exact SHA, lint/typecheck/build/focused browser results and known limitations before marking done; report NOT RUN explicitly. Do not merge/deploy draft work.

## Hybrid V2 scope
- Retain colored module icons, Tab Holder, Tab Header, Filter Tabs, Page Header and DashboardHeaderPortal. Apply V2 task-first layouts only within approved routes. Compare the existing route first and follow the [hybrid UI contract](../docs/ux/e-office-ui-design-system.md#hybrid-v2).
- Use mobile navigation with direct destinations. Preserve data through viewport changes and check safe areas, touch, keyboard and open overlays. Record real route evidence separately from prototype captures.

- For scrollable tab lists, verify Home, End and arrow keys keep the focused label visible inside the list. For chained dialogs, verify focus moves into the next dialog and returns to the original opener on final dismissal. Check short mobile viewports with the footer in reach.

## Selected V2 dashboard direction
- Owner selected [V2 dashboard reference](../docs/ux/e-office-ui-v2-reference.md) on 2026-12-14 for prototype recreation and future scoped redesign. Use its tokens and component anatomy for approved V2 dashboard work; do not apply a blanket restyle or change current runtime contracts. Current production design contract remains binding until migration PR approval and visual/regression evidence.

## Mandatory control fidelity — owner feedback
- Follow [V2 control fidelity](../docs/ux/e-office-ui-v2-controls.md) for every new or migrated control. No visible browser-native select dropdown, default date/time popup, unstyled controls or browser confirmation dialogs. Reuse existing Radix Select/Combobox/DropdownMenu and shared controls. Test open states, keyboard, focus, viewport collision and mobile; do not accept closed screenshots alone. Legacy migration must be separately scoped.
