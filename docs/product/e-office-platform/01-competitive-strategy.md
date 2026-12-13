# 01 — Competitive strategy
## Public evidence (reviewed 2026-12-13)
- https://kyta.fpt.com/vi/bang-gia — seven product families Platform, Smart Office, Signature, ALM, Gate, IOC and eGRC. Public Platform listed VND 2,500,000/user/month; Smart Office VND 500,000/user/month on retrieved Vietnamese pricing page. These are advertised offers, not comparable quotes or proof of actual contract price.
- https://kyta.fpt.com/vi/kyta-alm — public module catalogue including forms, workflows, accounts and document/contract lifecycle.
- https://kyta.fpt.com/vi/kyta-signature — public signing/identity claims; do not infer legal equivalence.
- https://kyta.fpt.com/vi/trung-tam-kien-thuc/tu-de-nghi-mua-sam-den-hop-dong-co-hieu-luc-hanh-trinh-procure-to-contract-tren-kyta-platform — public procure-to-contract positioning.
- https://kyta.fpt.com/vi/khach-hang/5-nam-mot-hanh-trinh-vinamilk-va-kyta-platform-chuyen-doi-so-toan-dien-tu-2020 — vendor-reported reference.
- https://kyta.fpt.com/vi/khach-hang/kyta-platform-cung-bo-noi-vu-giai-bai-toan-quan-tri-cong-trong-ky-nguyen-ai — vendor-reported public-sector scope.
No authenticated competitor UI, customer contract, independent performance test or full feature-level verification. Public claims are not independent proof.

## Proposed beachhead
IT/Application teams and business owners in Vietnamese mid-market companies with approval-heavy HR, Finance and Procurement, existing ERP and limited development capacity. Validate with real interviews. E-Office complements ERP rather than becoming an ERP. Initial value proposition: create and maintain governed internal workflows with low-code and AI, unified employee UX, self-host option subject to support economics, versioned metadata and open integration.
AI alone is not a differentiator; Kyta already advertises AI. CLI/MCP are candidate developer advantages, not verified competitor gaps. Win on measurable setup time, operator friction, change safety, integration effort and total cost, not feature count.

## Competitive scope matrix
| Capability | Public Kyta offering | E-Office baseline (static review) | Decision |
|---|---|---|---|
| Forms | eForm | compiler/runtime and builder WIP | P0 finish UX and release |
| Workflow | eFlow | ordered blocks, parallel, completion policies | P0 reuse, pre-submit conditions only |
| Documents | eWriter/eDLM | DOCX/PDF generation foundation, document storage | P0 generation and artifact integrity |
| Approvals/tasks | eRequest/eTask | approval and signing tasks | P0 unified inbox and request detail |
| Identity/org | eAccount | tenant RBAC/ACL and org | P0 hardening |
| Signing | Signature/eContract | electronic/USB/external OTP foundation | P0 acceptance for supported methods, no certification claim |
| ERP | integrations and workflow | connector/reference mapping WIP | P0 sandbox integration, fix secrets before enable |
| AI | advertised forms, document and workflow assistance | planned AI gateway/draft generator | P1 structured metadata only |
| Application platform | advertised low-code | document-type centric | P1 Application layer ADR and Data Builder |
| Lifecycle contracts | ALM/eCLM | signing and archive, no verified full CLM | P2 obligations/renewals/templates |
| Developer access | public API capabilities not exhaustively checked | versioned REST; CLI/MCP planned | P1 scoped SDK/CLI/MCP read-only |
| Collaboration/knowledge/office | Smart Office | no verified equivalent complete suite | P3 if customer evidence |
| eKYC/trust/attestation | Gate/Signature | no verified equivalent service | partner route after legal review |
| IOC/eGRC | separate suites | no verified equivalent | defer |

P0 pilot workflow; P1 differentiation; P2 adjacent customer demand; P3 deferred. No promise of feature parity or market dominance. Do not introduce a second workflow engine to chase parity.

## Hypotheses and measurement
Interview 5–10 target IT/business stakeholders (target, not completed). Capture 3 real anonymized process examples; identify current time to build/change, user errors, integration effort, total costs and procurement/security requirements. Validate that buyers will pay for governed workflow rather than only cheap signing.
Compare identical scenarios (same roles, data, steps, hardware, connectivity, permissions) with manual process/current tools; only compare Kyta directly if authorized trial and equivalent scope available. Measure median time-to-first-publish, developer intervention, task completion time, misnavigation, failed submissions, change regression, support tickets and cost per active tenant. Record baseline and target before pilot; no invented benchmark.
Commercial hypothesis: tenant/platform fee plus usage-based AI/signing/storage with transparent limits, optional self-host support. No price commitment until real cost model and willingness-to-pay.
