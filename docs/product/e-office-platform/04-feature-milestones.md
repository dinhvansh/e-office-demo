# 04 — Master feature milestones
Status: proposed feature backlog; not a release schedule or claim of implementation. Baseline 8b1322cf73bfe1cbc53c71ec572649b545959c13. IDs stable. M0-M11 product milestones are distinct from engineering PR phases 01A-08 and access stages A0-A6.

## Backlog accounting
133 original M-series work items + 20 linked K-series gap packages = 153 tracked entries (not 153 independent features). K-series packages refine or extend existing capabilities; retain original IDs and count them only once. All are planned or deferred, not accepted implementation. Priority is proposed, not an approved scope expansion. See [Kyta evidence and gap register](05-kyta-capability-gaps.md) and [Authorization V2](../../architecture/authorization-v2/README.md).

## Dependencies
M0 and M1 start together; M2 after approved UX and safe frontend seams; M3 reuses Core; M4 limited sandbox/pilot after connector security; M5 metadata ADR before schema/API changes; M6 builds on M5 and current compilers; M7 validated metadata/security; M8 contract/SDK work can start earlier after access prerequisites; M9 commercial exposure only after release gates; M10/M11 demand-gated. No new exposure or privileged writes authorized by this plan.

## M0 — Codebase & design foundation
Status: In progress; pilot only.

| Feature ID | Scope |
|---|---|
| M0.01 | Audit architecture and dependency graph |
| M0.02 | Remove verified dead code and duplicate scripts/components |
| M0.03 | Feature-based frontend organization |
| M0.04 | Incremental Form Builder extraction |
| M0.05 | Incremental Workflow Studio extraction |
| M0.06 | API client inventory and SDK contract |
| M0.07 | Coding rules and AGENTS |
| M0.08 | CI/CD and regression tests |
| M0.09 | Design system proposal and interactive prototype |
| M0.10 | Application architecture ADR |

**Exit gate:** Scoped design approval, behavior-preserving extraction, exact-SHA lint/typecheck/build/regression; no blanket deletions.

## M1 — Security foundation
Status: Planned; P0 backlog exists.

| Feature ID | Scope |
|---|---|
| M1.01 | Authentication/session hardening |
| M1.02 | Tenant isolation |
| M1.03 | RBAC and document ACL |
| M1.04 | Service accounts |
| M1.05 | Scoped API tokens |
| M1.06 | Tenant secret vault |
| M1.07 | Network egress policy |
| M1.08 | File upload security |
| M1.09 | Isolated document worker |
| M1.10 | Audit and log redaction |
| M1.11 | Rate limiting and quotas |
| M1.12 | Vulnerability scanning |
| M1.13 | Backup and restore tests |
| M1.14 | Job leasing, retry and idempotency |

**Exit gate:** Verified tenant/ACL/token/secret boundaries; applicable critical findings fixed and tested before exposure.

## M2 — Employee Workspace V2
Status: Planned.

| Feature ID | Scope |
|---|---|
| M2.01 | Workspace/Studio/Admin role-aware shell |
| M2.02 | Action-oriented homepage |
| M2.03 | Unified task inbox |
| M2.04 | Unified create request entry |
| M2.05 | Published app/type catalog |
| M2.06 | My requests and drafts |
| M2.07 | Record detail and timeline |
| M2.08 | Scoped global metadata search |
| M2.09 | Notifications and deep links |
| M2.10 | Responsive accessible UI, VI/EN |

### Linked Kyta gap packages (additional scope, not MVP commitment)
| ID | Parent work item(s) | Priority | Capability | Security and acceptance gate |
|---|---|---|---|---|
| K03 | M2.06/M6.09 | P1 | Saved views, Kanban, filter/group and authorized bulk actions (extend in M6) | Filter/count on authorized data; test mixed-scope bulk operation and inaccessible cards |

**Exit gate:** Approved high-fidelity UX; preserve URLs or explicit redirect ADR; mobile/keyboard and UAT for create/approve/sign/track.

## M3 — Document & Workflow Core V2
Status: Existing foundation; completion planned.

| Feature ID | Scope |
|---|---|
| M3.01 | Document upload and library |
| M3.02 | Numbering and classification |
| M3.03 | Document versions and archive |
| M3.04 | DOCX binding and PDF preview/official generation |
| M3.05 | Ordered blocks and sequential/parallel steps |
| M3.06 | ALL/ANY/MINIMUM_N policies |
| M3.07 | Pre-submit typed conditions |
| M3.08 | Participant assignment and review |
| M3.09 | Internal electronic signature |
| M3.10 | USB Token and PAdES verification |
| M3.11 | External invitation/OTP signing |
| M3.12 | Approval/reject/cancel and audit history |

### Linked Kyta gap packages (additional scope, not MVP commitment)
| ID | Parent work item(s) | Priority | Capability | Security and acceptance gate |
|---|---|---|---|---|
| K06 | M3.04/M3.11/M10.10 | P1 | Batch document preparation and send; remote signing adapter in M10 | Per-record and recipient authorization, retry per item, no auto-sign; provider/legal gate |
| K07 | M3.03/M10.08 | P1 | Document lifecycle and retention/hold policy | Distinct archive/restore/purge actions; signed originals immutable; test legal hold |
| K08 | M3.10/M1.06 | P1 | Independent signature verification UI/API, trust results; encryption/key lifecycle | Authorized artifact, key custodian separation; trust fixture and forbidden artifact test |
| K13 | M3.02 | P2 | Incoming/outgoing correspondence register, dispatch and receipt evidence | Separate registration/dispatch/routing rights and classification; test unauthorized dispatch |

**Exit gate:** Preserve Runtime V2 semantics and immutable release/instance/artifact. Hardware/trust evidence for supported signing methods; no legal certification claim.

## M4 — Integration & business pilot
Status: Existing foundation; ERP WIP.

| Feature ID | Scope |
|---|---|
| M4.01 | Tenant connection manager |
| M4.02 | ERP/API reference lookup and sync |
| M4.03 | Versioned field/response mapping |
| M4.04 | Safe outbound webhook and delivery history |
| M4.05 | Sandbox connection testing |
| M4.06 | ERP create/lookup/PDF attachment handoff |
| M4.07 | Retry/reconciliation/unknown commit |
| M4.08 | Operational status and error recovery |
| M4.09 | Payment Request template |
| M4.10 | Travel Expense template |
| M4.11 | Purchase Request template |

**Exit gate:** M1 connector security before enable. Three Golden Paths in synthetic sandbox for supported scope; no duplicate ERP write. Defer missing general-purpose capabilities to M5/M6; private pilot only after applicable gates.

## M5 — Low-code platform kernel
Status: Planned; ADR required.

| Feature ID | Scope |
|---|---|
| M5.01 | Application catalog and ownership |
| M5.02 | Application definition/version/release manifest |
| M5.03 | Business Record independent of optional Document |
| M5.04 | Entity/field schema and typed relations |
| M5.05 | Data validation and field/row access |
| M5.06 | Application permissions and environment boundaries |
| M5.07 | Schema evolution and migration |
| M5.08 | Record CRUD and pagination |
| M5.09 | App import/export and dependency validation |
| M5.10 | Release test/publish/compatible rollback |

### Linked Kyta gap packages (additional scope, not MVP commitment)
| ID | Parent work item(s) | Priority | Capability | Security and acceptance gate |
|---|---|---|---|---|
| K05 | M5.04/M6.05 | P1 | Master data stewardship, code uniqueness, hierarchy, import, activation/history | Separate consumer/steward/publisher; test foreign tenant reference and unauthorized import |

**Exit gate:** Metadata ADR, API/DB contracts, additive migration rehearsal, negative tenant/field/row tests; preserve legacy running instances; no arbitrary tenant SQL/code.

## M6 — Visual Low-code Studio
Status: Partial Form/Workflow tooling exists.

| Feature ID | Scope |
|---|---|
| M6.01 | Application Builder menus and views |
| M6.02 | Form Builder layout/drag-drop |
| M6.03 | Repeating tables and computed fields |
| M6.04 | Field visibility and validation |
| M6.05 | Data Builder entities/relations/reference lists |
| M6.06 | Workflow Builder on Runtime V2 |
| M6.07 | Document Template Builder |
| M6.08 | Integration mapping UI |
| M6.09 | List/detail views and Report Builder |
| M6.10 | Preview as role and simulation |
| M6.11 | Version diff and publish readiness |
| M6.12 | Starter template catalog |

### Linked Kyta gap packages (additional scope, not MVP commitment)
| ID | Parent work item(s) | Priority | Capability | Security and acceptance gate |
|---|---|---|---|---|
| K01 | M6.07 | P1 | Online editor and template binding | Editor view/edit grants; immutable signed versions; license/security gate; test save/conflict and denied edit |

**Exit gate:** Three apps without custom business code within declared supported scope; deterministic validation, versioned releases and review. No free-form runtime graph implied.

## M7 — AI-native Builder
Status: Planned.

| Feature ID | Scope |
|---|---|
| M7.01 | AI gateway/provider policy |
| M7.02 | Natural-language brief and clarification |
| M7.03 | Prompt-to-application structured metadata |
| M7.04 | AI form and data-schema suggestions |
| M7.05 | AI workflow suggestions within supported runtime |
| M7.06 | AI document template/mapping suggestions |
| M7.07 | Explain compiler errors and draft repair |
| M7.08 | Diff/preview and human review |
| M7.09 | Prompt injection and redaction controls |
| M7.10 | AI quotas and cost telemetry |
| M7.11 | Evaluation dataset and reproducible tests |

### Linked Kyta gap packages (additional scope, not MVP commitment)
| ID | Parent work item(s) | Priority | Capability | Security and acceptance gate |
|---|---|---|---|---|
| K15 | M7.04/M7.07 | P1 | AI validation/regex suggestions and explain/preview | Draft only, safe regex limits and compiler validation; test unsafe expression and unauthorized publish |
| K16 | M7.05/M11.02 | P1 | AI classification, checklists and approval recommendations | Advisory only, policy-context scope and no automatic decisions; test unauthorized action |
| K17 | M7.06/M10.04 | P1 | OCR and document extraction with evidence and review | Source ACL, field masks, confidence and review before write; test hidden field leakage |

**Exit gate:** Compiler/permission validation, no raw secrets/SQL/shell or auto-publish/approve/sign. Measure GP build time with/without AI.

## M8 — Developer Platform: API/SDK/CLI/MCP
Status: Design-only registry exists.

| Feature ID | Scope |
|---|---|
| M8.01 | OpenAPI inventory and stable operation IDs |
| M8.02 | Capability registry validation/drift |
| M8.03 | Typed SDK and error contracts |
| M8.04 | Delegated OAuth/PKCE and service account policies |
| M8.05 | CLI auth/whoami/capabilities/request types |
| M8.06 | CLI metadata export/validate/plan after API support |
| M8.07 | Local stdio MCP reads |
| M8.08 | Remote Streamable HTTP MCP with OAuth |
| M8.09 | Scoped document metadata/task read APIs |
| M8.10 | Restricted draft write with consent/idempotency |
| M8.11 | Versioned metadata Git/GitOps and sandbox fixtures |

**Exit gate:** A0-A6, M1 prerequisite; default deny, per-call authorization, no arbitrary HTTP/SQL/shell, no approve/sign/publish in MVP. A0-A4 may run in parallel earlier.

## M9 — Commercial V1 and operations
Status: Planned.

| Feature ID | Scope |
|---|---|
| M9.01 | Tenant onboarding wizard |
| M9.02 | Workspace branding and domain |
| M9.03 | Subscription/entitlements and metering |
| M9.04 | AI/signing/storage quotas |
| M9.05 | Customer import/migration |
| M9.06 | Staging/prod isolation and rollout |
| M9.07 | Monitoring, incident alerts and runbooks |
| M9.08 | Backup/restore/DR and upgrade/rollback |
| M9.09 | Support/admin/user docs and training |
| M9.10 | Privacy/retention/export/delete and legal review |
| M9.11 | Pricing and cost validation |
| M9.12 | Paid pilot, UAT, SLA and feedback |

**Exit gate:** G0/G6-G10: verified security, restore drill, qualified compliance review, real pilot and release approval. Limited paid private pilot may precede public SaaS.

## M10 — Contract Lifecycle and DMS
Status: Planned, demand-gated.

| Feature ID | Scope |
|---|---|
| M10.01 | Contract templates and records |
| M10.02 | Review and negotiation versions |
| M10.03 | Internal/external ACL collaboration |
| M10.04 | Clause library and reviewed extraction |
| M10.05 | Approval and signing |
| M10.06 | Obligations/owners/due dates |
| M10.07 | Renewal/expiry/amendments |
| M10.08 | Search/retention/archive/access history |
| M10.09 | Contract dashboards and ERP references |
| M10.10 | Authorized partner signing/identity integrations |

### Linked Kyta gap packages (additional scope, not MVP commitment)
| ID | Parent work item(s) | Priority | Capability | Security and acceptance gate |
|---|---|---|---|---|
| K02 | M10.02/M10.03 | P2 | Concurrent collaboration, comments, track changes and revision comparison | Explicit collaborator ACL and expiry; test revoked external participant and finalized version |
| K09 | M10.10 | P2 | CeCA partner certification integration and evidence | Authorized provider and legal review; verify receipt, scope and failed certification; no own certification claim |
| K10 | M10.10 | P2 | eID/eKYC provider integration, consent and evidence retention | Privacy/legal gate; test consent, cross-tenant access and data deletion policy |

**Exit gate:** Validated customer demand, legal/security review, immutable signed originals and revision lineage, obligation/renewal UAT.

## M11 — Enterprise suite and ecosystem
Status: Deferred, demand-gated.

| Feature ID | Scope |
|---|---|
| M11.01 | Knowledge base and scoped search |
| M11.02 | Enterprise AI assistant with authorized retrieval |
| M11.03 | Task/project/workspace management |
| M11.04 | Calendar/meeting/booking integrations |
| M11.05 | Business dashboards and KPI |
| M11.06 | Advanced runtime timers/escalation/delegation after ADR |
| M11.07 | Marketplace and versioned extensions |
| M11.08 | SSO/SCIM and enterprise federation |
| M11.09 | Advanced reporting/IOC |
| M11.10 | Risk/compliance eGRC after domain validation |

### Linked Kyta gap packages (additional scope, not MVP commitment)
| ID | Parent work item(s) | Priority | Capability | Security and acceptance gate |
|---|---|---|---|---|
| K04 | M11.06 | P2 | Event/scheduled triggers, timers, runtime branches and subflows | Runtime ADR first; service identity, per-step bounds and idempotency; test denied trigger and duplicate event |
| K11 | M11.10 | P3/deferred vertical | Loan case management, verification, approval, disbursement handoff | Separate regulated-domain PRD; maker/checker and financial data restrictions; lender integration only |
| K12 | M11.03 | P3/deferred | Attendance check-in/out, corrections and HR/payroll export | Own/team scope; correction approval and separate export; labor/privacy review |
| K14 | M11.03 | P3/deferred | Internal newsfeed, announcements and acknowledgement | Audience scope, author/publisher and moderation; test restricted audience |
| K18 | M11.01/M11.02 | P2 | ACL-scoped knowledge ingestion, retrieval and cited answers | Revocation-aware retrieval and output; test cross-tenant and revoked source |
| K19 | M11.09 | P3/deferred | ETL/data platform, warehouse/marts, operational dashboards and alerts via integration | Prefer external data platform; source/mart/report row/field enforcement; test aggregate and export leakage |
| K20 | M11.10 | P3/deferred | Risk register, controls, assessments, findings, evidence and remediation | Assessor/reviewer segregation, evidence ACL and audit; domain expert acceptance |

**Exit gate:** Separate PRDs/ADRs and validated demand, support capacity, access controls and commercial viability. Do not rebuild ERP/trust providers.

## Delivery rule
Each feature needs PRD, UX state/role map, API/data contract, threat/impact analysis, test criteria, migration/rollback and approval for material changes. Track planned/implemented/tested/accepted separately. Existing contracts remain authoritative. Review 03-readiness-gates.md and 02-golden-path.md. No production data or employer confidential information in demos. No automatic approve/sign/publish in MVP.
