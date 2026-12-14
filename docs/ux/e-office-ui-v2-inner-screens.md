# V2 inner-screen implementation reference
Status: upgraded interactive HTML concept, not production implementation or approved screenshots. Preserves owner-selected dashboard visual direction and existing 23-screen prototype. No backend/API/database/real authentication/AI/signature changes.
 
| Zone / screen | Purpose-built layout and local behavior |
|---|---|
| Workspace home | unchanged approved direction |
| Inbox | metrics, task filter tabs, searchable rows, context action |
| Create | stepper, categorized app cards, search |
| Draft | sectioned form, sample attachment, amount and route side panel |
| Approval | evidence/amount, decision/comment, assignee and route |
| Sign | paper preview with zoom, explicit method/Agent boundary, simulated action |
| Track | record summary, timeline, local decision comments |
| Documents | library metrics, draft/signed filters, search |
| Apps | application cards, environment/status, search |
| Form | palette, selectable canvas, field inspector, add/reorder, mobile preview |
| Workflow | supported step palette, ordered node canvas, selected inspector |
| Data | entity selector, typed field table, relation diagram, add TEXT key |
| Template | paper preview and editable mapping, anchor context |
| Integration | sandbox connection detail, mapping and retry/reconciliation notes |
| AI | brief, example prompts, fixed proposal workbench, human review boundary |
| Release | DEV/TEST/PROD lane, checklist, local validate/review, edits invalidate review |
| Org | selectable legal entity tree, scoped sample department list |
| Roles | role list, selected profile, draft capability checkboxes and scope |
| Fields | color + text field matrix, record/export scopes |
| Access | subject/action input, explanatory decision panel, fixed simulation |
| Tokens | purpose-bound mock service principal, simulated disable |
| Audit | result filter, search, actor/channel/operation table |
| Catalog | milestone and text filter over all 153 work cards |
 
## Patterns
Shared page heading/breadcrumb, icon tile, metrics, toolbar, table row, semantic status chip, surface/card, split detail, form stepper, paper preview, canvas/inspector and policy matrix. Use existing production primitives and domain contracts when porting. Existing business and visual contracts stay binding until scoped PR review. Do not copy demo data or simulated permission/approval behavior into production.
 
## Verification
Existing prototype tests retained; add interaction tests and per-screen desktop/mobile rendering captures at 1648×928 and 390×844. CI screenshot artifact e-office-v2-design-evidence. Capture evidence before visual signoff; test other required tablet/desktop sizes in implementation. Actual visual comparison, UAT and independent access testing remain pending. Payment Request is the only interactive Studio schema; other app cards are examples. Online editor/CLM/Report/etc remain planned. No real AI, ERP call or publish.
