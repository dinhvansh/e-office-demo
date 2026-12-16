# E-Office V2 interactive concept
Open index.html locally in a browser (GitHub file viewer may show source; download the file to open). Self-contained HTML/CSS/JS, no network, no data storage, no production API or authentication, no actual AI/signing/publish. Uses current blue/slate design language as starting point, proposed layout only. 
78 interactive screen concepts organized in eight groups, plus a searchable directory and the existing catalog of 153 work cards. See [screen mapping](screen-map.md). Concept state selector illustrates loading/empty/error/denied/pending/stale. Main journeys: create -> draft -> approve -> track; signing preview; AI draft -> form/flow -> validate/review/publish simulation; access role/field/effective check. Approval/publish are visibly simulated, not enforcement. Real UX redesign still needs authenticated screen capture, owner approval, detailed per-screen design and UAT. This is not comprehensive high-fidelity UI for all 153 items.
Run from frontend: npx playwright test --config=playwright.prototype-review.config.ts. Tests are mocked concept navigation and responsiveness, not production regression. Current design system and frontend AGENTS remain binding.

## V2 visual direction selected by owner
Dashboard, shell, timeline, calendar, notifications, favorite apps and assistant rebuilt from the selected image. See [design reference and component breakdown](../../../ux/e-office-ui-v2-reference.md). 23 existing mock screen concepts preserved. Calendar, AI, search, contracts and reports use local sample data. New browser tests capture desktop/mobile screenshots; exact SHA evidence pending.

## Inner-screen refinement — Workspace
All seven non-home Workspace screens have purpose-built V2 layouts: task list/filter, app selection, request editor, approval, signing preview, record timeline and document library. Search/filter, local draft fields/comments and preview zoom are local simulations. Payment form remains representative; real business schemas and backend operations are not implemented. Home is unchanged.

## Inner-screen refinement — Studio
All eight Studio screens now have V2 purpose-built layouts with app/environment context, visual form and workflow canvas, inspector, entity relationship view, document preview/mapping, ERP sandbox, AI draft workbench and release checklist. Add/select/reorder form fields, save step attributes, add TEXT entity field, change mapping, generate fixed sample proposal, and validate/review are local interactions; no real compiler/API/model/runtime. Edits invalidate simulated release review. Only Payment Request is the interactive Studio sample.

## Inner-screen refinement — Admin and full coverage
All seven Admin concepts now use V2 layout, including entity tree, role selection, field matrix, access decision details, scoped account, audit filters and feature catalog. All 23 screens now have purpose-built content and local interactions where applicable. See docs/ux/e-office-ui-v2-inner-screens.md. Added per-screen desktop/mobile capture and interaction tests. Exact-SHA CI and visual approval pending.

## Dropdown fidelity
All select controls are enhanced by one shared V2 combobox with a portal menu, viewport positioning, keyboard and selected state. Native select elements are hidden state bridges only. Existing event behavior retained; prototype tests exercise visible controls rather than selectOption. Open-state screenshots added to CI. See docs/ux/e-office-ui-v2-controls.md. No production control migration in this PR.


## EX06 · Expanded screen review

Use Tất cả màn hình in the sidebar or the mobile screen picker. Search ignores Vietnamese diacritics. The directory groups work, signing, office, design, administration, operations, accounts and specialist workflows. Existing 23 screens remain available. The new 55 examples include configurable forms, local record lists, linked detail panels and simulated decisions. Shared list layouts do not constitute full business implementations. The page fragment selects only a screen, with no record identifiers or credentials. No additional dependencies or production routes.

Impact limited to this local prototype, documentation and the prototype browser tests. No migrations, deployment, public signing UI, production runtime, credentials or integration changes. Revert these files together. Owner and accessibility review remain open.

## Horizontal workflow preview

Open index.html#flow. The ordered diagram uses native HTML, CSS, SVG and browser events. No library or external asset is required. Select a card or numbered step to configure it. Drag the background to pan, drag a card to arrange it, use the zoom controls or Ctrl/Command + wheel, and choose Vừa khung to fit. Arrow keys pan when the diagram has focus. Plus, minus and 0 adjust the view. Căn hàng restores the layout. Only the explicit ordering buttons change the sample sequence. There is no arbitrary branching, production execution or persistent workflow write.

## EX06 conditional routing and signing review

In #flow, choose Điều kiện. Combine typed rows in one AND or OR group, choose both outcomes and change the sample inputs. The highlighted path and #simulate share the same local evaluation. The diagram represents a decision made before submission. The Workspace payment fixture remains independent of the Studio draft. The local model supports one decision after the ordered steps, with no nested groups. Assignment and SLA are draft choices. Timers, escalation, delegation, event delivery, retries and subflows do not run. See ../09-workflow-evolution.md for runtime prerequisites.

In #newsign, use the sample or select a local DOC, DOCX or PDF. Only its display name is retained. No bytes are read, uploaded, converted or signed. The placement sheet is illustrative. Discussion in #approval, #sign and #esign stays in the tab and never decides a task. Reload to clear the fixtures.

## Wave 3A.1 — legacy journey review

See the [review checklist and limits](../execution/Wave3A1-prototype.md). Additional actions appear under each screen heading. Use dummy data only. The document library and signature setup are separate entry points. Profile and watermark images can be previewed locally. No credentials or files should be submitted to a server.
