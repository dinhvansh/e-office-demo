# 11 — UX inventory and approval gate
Source route list checked on baseline 7206b938fcb73f7370429ed35b355ab5455780bf; all 39 actual page.tsx routes below. Existing screens do not imply feature acceptance. Proposed target shell and per-screen states in frontend-v2/02 and 08; current design system remains binding until owner approves V2.
| Current route | Target zone | Main task / gate |
|---|---|---|
| /login | Auth | sign in, invalid/disabled/config unavailable |
| /forgot-password | Auth | request reset, generic response |
| /reset-password | Auth | validate token and reset, expiry |
| / | Workspace | actionable dashboard, scoped counts |
| /approvals | Workspace | assigned approval list |
| /approvals/[id] | Workspace | inspect and decide active task |
| /archive | Workspace | scoped archive; restore/purge separately |
| /audit/[documentId] | Admin/record | evidence, scoped export |
| /departments | Admin | org hierarchy, tenant validation |
| /document-types | Studio | catalog and configured flags |
| /document-types/[id]/configure | Studio | draft release, Form/Template/Flow/ERP, validate/publish |
| /documents | Workspace | scoped library list, view/download separately |
| /documents/[id]/flow | Workspace | runtime snapshot timeline |
| /external-orgs | Admin | partners, approved external access |
| /my-tasks | Workspace | assigned actionable task inbox |
| /notifications | Workspace | own notifications, safe deep links |
| /organization | Admin | organization overview |
| /positions | Admin | position directory, no implicit clearance |
| /profile | Account | personal settings, session |
| /requests/create | Workspace | choose published type, capability/load/error |
| /requests/drafts/[formInstanceId] | Workspace | save/preview/submit, lock conflict |
| /roles | Admin | role/capability/scoped grant |
| /settings/billing | Admin | plan/usage entitlements |
| /settings/system | Admin | system/SMTP settings, masked secrets |
| /settings/tenant | Admin | tenant config, access scope |
| /sign-requests | Workspace | signing record list |
| /sign-requests/create | Workspace | upload PDF, configured route |
| /sign-requests/[id] | Workspace | detail/history, contextual action |
| /sign-requests/[id]/editor | Signing studio | place fields, coordinate/rotation |
| /sign-requests/[id]/internal-sign | Signing | explicit assigned method, Agent guidance |
| /sign-requests/[id]/sign | Signing | preserve existing entry eligibility |
| /users | Admin | user lifecycle and memberships |
| /webhooks | Admin | scoped integration, delivery logs |
| /workflows | Studio | flow catalog |
| /workflows/[id]/configure | Studio | existing 3-step wizard |
| /docs/webhooks-api-token | Developer | current API help and limitations |
| /privacy | Public | legal text approved separately |
| /sign/[token] | External signing | invitation/OTP, no token logging |
| /terms | Public | legal text approved separately |
## Proposed screens not existing
Application catalog/detail, entity/data builder, view/report builder, AI Studio, app release review, permission explorer, service accounts/scoped tokens, developer portal, online editor/CLM and later Smart Office domains. Each requires PRD+API+role/state map and explicit route ADR. No route proliferation before application context.
## Screen acceptance template
ID, persona, job-to-be-done, current screenshot, approved desktop/mobile high-fidelity, keyboard order, primary/secondary CTA, every loading/empty/error/permission/pending/stale/success state, server contract, ACL, input validation and negative tests. Capture at 390x844, tablet, 1366x768, 1920x1080. Do not redesign signed/legal/public screens without domain approval.
## Prototype scope
Golden Path priority: dashboard -> create -> form draft -> review -> active approval -> signing -> tracking; Studio app configuration -> draft -> validate -> publish review; Admin role/data policies -> simulate. Wireframes are concepts, not high-fidelity approval. Live browser baseline and interactive prototype remain pending. User UAT must demonstrate no loss of state or access, fewer wrong navigations and measurable task completion.
