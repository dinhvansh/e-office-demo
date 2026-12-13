# 05 — Kyta public capability gap register
Status: proposal, NOT implemented, NOT additional committed MVP scope. Review date 2026-12-13. Baseline master backlog: 133 items, M0-M11; retain original IDs. K01-K20 are proposed refinement/gap packages, not a revised count of implemented features. Public marketing is evidence of advertised capability only, not measured equivalence.

## Sources
- https://kyta.fpt.com/vi/bang-gia (Platform, Smart Office, Signature, ALM, Gate, IOC; includes attendance, correspondence, newsfeed and data platform capabilities)
- https://kyta.fpt.com/vi/kyta-alm (named modules, online editing and collaboration, repository, Trusting, CeCA)
- https://kyta.fpt.com/vi/kyta-signature (eContract, CeCA, eCondrive)
- https://kyta.fpt.com/vi/kyta-gate (eID/eKYC and eLMS)
- https://kyta.fpt.com/vi/trung-tam-kien-thuc/kyta-intelligent-giai-phap-ai-toan-dien-cho-giao-ket-dien-tu-va-quan-tri-du-lieu (AI negotiation, approval recommendations, Regex and OCR)
- https://kyta.fpt.com/vi/trung-tam-kien-thuc/kyta-platform-2025-mot-nam-nhin-lai (AI across form, request and contract)
No authenticated Kyta account, independent UAT, exact current SKU entitlement, or exhaustive hidden-feature inventory. Agentic Social branding not independently confirmed in this review; retain as research question, not verified product.

## Proposed gap packages
| ID | Kyta reference | Target milestone | Coverage | Proposed capability | Acceptance boundary |
|---|---|---|---|---|---|
| K01 | eWriter | M6/M10 | Partial | Online document editing, supported formats, version history, controlled save and template binding | Integrate suitable editor after license/security review; preserve signed originals |
| K02 | eCollaboration | M10 | Mapped, detail missing | Concurrent editing, comments, track changes, compare revisions and negotiation history | ACL for external participants, conflict/merge tests and immutable finalized version |
| K03 | eRequest | M2/M6 | Mapped, detail missing | List/Kanban views, filter/group, saved views, bulk operations | Respect task state, record ACL and per-item failures |
| K04 | eFlow | M3/M6/M11 | Partial at advanced level | Scheduled/event/webhook triggers, wait/timer, SLA/escalation, runtime branches and subflows | New runtime ADR; do not assume existing ordered blocks support these |
| K05 | eCatalogue | M5/M6 | Mapped, detail missing | Shared master data stewardship, code uniqueness, hierarchy, imports, activation, history | Tenant-scoped reference/version controls and reconciliation |
| K06 | eContract | M3/M10 | Partial | Batch contract creation/sign requests from tabular input, provider-specific remote signing integration | Validate each record, per-item status and retry, no automatic signing; qualified legal review |
| K07 | eDLM | M3/M10 | Partial | Document lifecycle policies, controlled publication, classification, retention/hold, metadata search | Immutable versions, scoped search, approved retention policy |
| K08 | Trusting | M1/M3/M10 | Partial | Independent signature verification UI/API, trust chain/timestamp/revocation results; document encryption/key lifecycle | No unsupported trust claim; hardware and provider acceptance |
| K09 | CeCA | M10 | Missing explicit scope | Electronic contract certification partner adapter, evidence receipt, status verification | Authorized provider and qualified legal review; do not build or claim own certification service |
| K10 | eID/eKYC | M10 | Partial | Identity verification via authorized provider, consent, evidence/status and data retention | No direct access to government data assumed; privacy review |
| K11 | eLMS | Deferred vertical | Missing | Loan application/case, verification, approval, disbursement handoff | Separate regulated-domain PRD; integrate lender core, not a generic financial ledger |
| K12 | Smart Office | M11 | Missing | Attendance check-in/out and approved corrections, export to HR/payroll | Labor/privacy review and existing HR integration first |
| K13 | Smart Office | M3/M11 | Partial | Incoming/outgoing correspondence, registration, dispatch, routing and receipt evidence | Business numbering, role access and retention |
| K14 | Smart Office | M11 | Missing | Internal newsfeed, announcements and audience targeting | Scoped publication, acknowledgement and moderation |
| K15 | Intelligent | M7 | Partial | Natural-language field validation suggestions, safe regex checks, explanation and preview | Deterministic validation, regex resource limits and human acceptance |
| K16 | Intelligent | M7/M11 | Partial | AI request classification, document checklist, approval recommendation with rationale and policy references | Advisory only; no automatic decision or authority elevation |
| K17 | Intelligent | M7/M10 | Partial | OCR/extract document data and obligations into reviewable fields with provenance | Confidence/error handling, human review, document sandbox and privacy |
| K18 | Intelligent / Wiki | M11 | Partial | Tenant/ACL-scoped knowledge ingestion, search and cited answers, permission revocation propagation | No raw unrestricted retrieval, adversarial prompt and tenant tests |
| K19 | IOC | M11 | Partial | Data intake/staging/validation, ETL orchestration, warehouse/lake/marts, batch/stream analytics, operational metadata, dashboards and alerts | Prefer external data platform integration; separately validate scale and freshness; no new ETL engine by default |
| K20 | eGRC | M11 | Partial | Risk register, control catalog, assessment/testing, findings, action plans, evidence and reporting | Proposed scope, not verified one-to-one vendor parity; domain expert approval |

## Priority decision proposed for owner review
- P0/P1: K01 (online editor after licensing review), K03/K05 for operational UX, K06 batch preparation, K07 document lifecycle basics, K08 verification, K15-K17 AI assistance where needed for Golden Paths. Each requires scoped PRD and accepted security dependencies; don't delay current safe refactor.
- P2: K02, K09/K10 (partner-led), K13, K18 and advanced K04. These are not permission to implement or deploy privileged functionality.
- P3/defer: K11, K12, K14, K19, K20 until validated demand. IOC data platform should be an integration decision, not a duplicate engine. Other Smart Office functions (task/KPI/calendar/workspace/booking/meeting/wiki) already mapped at M2/M11 but need detailed PRDs.

## Acceptance and maintenance
All K01-K20 now have explicit parent M-series IDs, one primary delivery milestone, proposed priority and security acceptance in [04-feature-milestones.md](04-feature-milestones.md). The mapping is planning-only; implementation requires approval and the relevant gates. Record exact source, user journey, API/data contract, authorization, security, UI states and negative tests. No claim of parity unless comparable acceptance tests pass. Preserve current MVP and release gates; legal trust/identity services use eligible providers, not invented certification. Review competitor public sources periodically and validate on a permitted trial before final comparison.
