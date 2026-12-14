# E-Office Platform — Product master plan
Status: PROPOSED / PREPARATION INCOMPLETE / NOT A RELEASE CLAIM
Date: 2026-12-13. Baseline: c4ae1f5da33d153ef89ffb592419ea3f81b0cd7c. Scope: competitive product planning, not a claim of parity or market leadership.

## Read order
1. [Competitive strategy and feature scope](01-competitive-strategy.md)
2. [Golden Path requirements and acceptance](02-golden-path.md)
3. [Readiness gates and missing specifications](03-readiness-gates.md)
4. [Master feature milestones M0-M11](04-feature-milestones.md)
5. [Kyta public capability gap register (proposed)](05-kyta-capability-gaps.md)

Engineering foundation: ../../architecture/frontend-v2/README.md.
External access: ../../architecture/platform-access/README.md.
Existing UI design system and AGENTS remain authoritative until approved changes. Product concepts here are not authorization to change database/API or activate AI/MCP/CLI.

The strategy starts with Vietnamese mid-market internal business approvals and ERP-linked documents, not replacing all Kyta product lines. Assumptions on customer segment, pricing, milestones and differentiation must be tested with users; no revenue or adoption claims. Do not use employer confidential information or production data for product demos.

Preparation is sufficient to start scoped refactoring, not to declare product design complete. High-fidelity screens, approved UX, application metadata ADR, detailed API contracts, security verification, compliance, operations and commercial validation remain open.

## Authorization gate for every product capability
[Authorization V2](../../architecture/authorization-v2/README.md) applies to M0-M11 and K01-K20. Each work item needs a permission impact map and negative tests before implementation/activation. Target role templates are not runtime grants.

## Unified backlog
The master milestones now include all K01-K20 gap packages alongside 133 original work items. Total 153 tracked entries, including overlapping refinements; not 153 unique or implemented features. Deferred verticals remain deferred. Use the master roadmap for delivery and gap register for competitor evidence.

## Detailed preparation specifications
- [Application and Data Engine ADR](06-application-data-engine.md)
- [Metadata contract and structural schema seed](07-metadata-contract.md)
- [AI architecture and evaluation](08-ai-engine.md)
- [Workflow evolution](09-workflow-evolution.md)
- [Operations, compliance and commercial preparation](10-operations-commercial.md)
- [Actual screen inventory and approval](11-ux-screen-inventory.md)
- [Competitive traceability recheck](12-competitive-traceability.md)
- [Preparation exit gate and next work](13-preparation-exit.md)
- [Machine-readable work register](feature-register.v1.json)

## Feature-level requirements
[153 work cards by milestone](feature-specs/README.md), with specific actor, behavior, permission and acceptance criteria. Drafts, not implementation authority.

## Detailed implementation and release design
- [Physical data model and migration proposal](14-physical-data-design.md)
- [Target application API contracts](15-target-api-contract.md)
- [Threat model and QA plan](16-threat-model-and-qa.md)
- [Compliance and commercial workbook](17-compliance-commercial-workbook.md)
- [Decision and blocker log](18-implementation-decision-log.md)

## Interactive UI concept
[Prototype instructions](prototype/README.md) · [Self-contained HTML](prototype/index.html). 23 representative screens and local mock journeys; owner approval and actual UI acceptance pending.

## Per-screen UX specifications
[39 existing screen cards](ux-specs/01-existing-screens.md) · [42 target screen cards](ux-specs/02-target-screens.md) · [screen register](ux-specs/screen-register.json). These specify persona, layout, actions, states, authorization and acceptance; they are not 81 approved high-fidelity mockups.

## Execution handbook
[Execution pipeline, dependencies, runtime sequences and agent runbook](execution/README.md) is the delivery flow for all 153 work cards. Start from EX00 review and follow explicit gates; not release authority.
