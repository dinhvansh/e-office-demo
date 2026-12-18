# ADR-08 — Multi-provider AI gateway and standard task templates

**Status:** Development contract approved by owner for Wave 7. External connectivity stays disabled pending profile, security and legal approval.
**Date:** 2026-12-18  
**Scope:** Wave 7 / EX13 / M7.01–M7.11  
**Depends on:** Authorization V2, Wave 5 application access, Wave 6 application studio, existing Runtime V2  
**Related:** [AI engine](08-ai-engine.md), [readiness gates](03-readiness-gates.md), [decision log](18-implementation-decision-log.md), [threat model](16-threat-model-and-qa.md)

## Decision summary

E-Office will use a provider-neutral AI gateway. The gateway supports multiple configured providers through one internal contract. A tenant or purpose selects an approved provider profile. Provider credentials, model identifiers and endpoint details stay on the server.

The first release produces bounded, structured proposals. Deterministic compilers, authorization checks and existing release workflows remain authoritative. AI cannot publish an application, approve a task, sign a document, send ERP data, change permissions or execute arbitrary tools.

No provider is selected by this draft. Provider activation requires a separate configuration review and a successful evaluation pack.

## Goals

- Route different purposes to different approved providers.
- Support fallback only when the fallback profile is approved for the same purpose and data class.
- Keep the application API independent from provider SDKs.
- Return validated structured drafts, diagnostics and provenance.
- Offer standard templates for repeatable E-Office tasks.
- Measure latency, token usage, cost, quality, safety and provider errors per tenant and purpose.

## Non-goals

- Autonomous workflow execution or approval.
- General chat over unrestricted tenant data.
- Training a provider with customer data.
- Sending passwords, private keys, PINs, connector secrets or raw signing material.
- Automatic model selection without policy and budget checks.
- A generic online document editor.

## Provider-neutral contract

Each provider adapter implements one gateway contract.

'generateStructured(request, policy) -> response'

The request includes purpose ID, tenant and actor scope, sanitized input blocks, allowed capability IDs, output schema ID and version, selected model profile, deadline, token budget and idempotency key.

The response includes a validated output envelope, provider and model profile IDs, prompt and policy hashes, usage and estimated cost, finish reason, safety and redaction results, timestamps, warnings and provenance references.

Provider adapters never receive access tokens, database credentials, connector credentials or signing material.

## Provider profiles

A provider profile is an allowlisted server configuration.

| Property | Meaning |
| --- | --- |
| provider_id | Internal adapter name |
| model_id | Provider model identifier |
| purposes | Allowed task IDs |
| data_classes | Maximum data classification accepted |
| region | Processing location |
| retention_mode | Provider retention policy |
| max_input_tokens | Request limit |
| max_output_tokens | Response limit |
| timeout_ms | Hard request deadline |
| budget_key | Tenant and purpose quota |
| fallback_profile_id | Optional approved fallback |
| enabled | Explicit activation switch |

A fallback must have compatible data class, purpose, region, retention and output schema constraints.

## Standard task templates

The gateway ships versioned templates. Each template has an input schema, output schema, allowed data classes, capability allowlist, redaction rules and evaluation set.

| Template | Output and boundary |
| --- | --- |
| APP_BRIEF_TO_DRAFT.v1 | Structured application proposal and unresolved questions. Compiler rejects unknown types, unsafe formulas, invalid references and unsupported permissions. |
| APP_SCHEMA_SUGGEST.v1 | Typed add, change or remove operations with rationale and compatibility impact. No automatic application. |
| WORKFLOW_PLAN_SUGGEST.v1 | Ordered blocks and steps using Runtime V2. Unsupported branching, delegation and escalation become gaps. |
| TEMPLATE_MAPPING_SUGGEST.v1 | Proposed document bindings with confidence and unresolved anchors. No file, connector or ERP call. |
| COMPILER_ERROR_EXPLAIN.v1 | Plain-language error explanation and bounded repair proposal. Original draft remains unchanged until applied by a builder. |
| OCR_EXTRACT_ADVISORY.v1 | Extracted fields with confidence, source locations and review flags. Low-confidence values require human confirmation. |

## Data handling policy

Before provider routing, the gateway applies tenant scope, field policy and redaction.

Default provider-visible data includes application metadata, synthetic samples, explicitly permitted non-sensitive fields, sanitized compiler diagnostics and approved document metadata.

Default-denied data includes passwords, tokens, private keys, PINs, signature evidence, ERP credentials and raw responses, hidden or sensitive fields, unrelated tenant records, unrestricted document content and legal, health, salary or identity data without an approved purpose.

Raw prompts and responses are excluded from ordinary logs. Audit stores hashes, purpose, actor, provider profile, policy version, outcome, usage and cost. Full content retention requires explicit policy, encryption, restricted access and a deletion schedule.

## Authorization and safety

Every request checks authenticated session, tenant and environment scope, purpose permission, field visibility, provider eligibility, quota and budget, output schema and capability allowlist.

Tool requests are capability requests. They never grant permission. The gateway fails closed on policy errors, schema errors, timeout, unsafe output or provider mismatch.

Human review is mandatory before applying a proposal. Existing maker, reviewer and publisher separation remains in force.

## Retry, idempotency and cost

Each request has an idempotency key derived from tenant, actor, purpose, draft version and client operation ID. A retry cannot create a duplicate draft operation. Provider retries use bounded backoff and never run inside a database transaction. Fallback creates one gateway audit chain.

Store redacted provider, model, purpose, schema, latency, finish reason, token usage, estimated cost, budget decision, safety outcome, request hash, response hash and fallback count.

## Evaluation and rollout

The evaluation pack covers valid briefs, missing thresholds, unsupported Runtime V2 branches, prompt injection, hidden salary requests, fake roles, malicious schemas, stale drafts, quota, timeout, duplicate retry, OCR uncertainty, revoked sources, provider failure and redacted telemetry.

Keep all profiles disabled. Implement the gateway contract, schemas and test adapters. Run synthetic evaluation, enable one approved profile in staging, run authenticated browser checks, complete security, privacy, legal and cost review, then enable per tenant and purpose. Production remains off until the release gate is accepted.

## Open decisions for approval

- Which providers and processing regions may be configured first?
- Which purposes may use real document content?
- Which data classes may leave the E-Office deployment?
- Is provider-managed retention permitted?
- What monthly and per-request budgets apply?
- Who owns security, privacy and legal approval?

**Proposed decision:** approve the provider-neutral gateway and standard template contract. Keep all provider profiles disabled until the open decisions and evaluation evidence are approved.

## Installation-to-intelligence lifecycle

AI capability grows from explicit enterprise configuration and observed usage. The system does not infer authority, business rules or sensitive access from model output.

### Phase 0 — Installation and provider setup

The operator chooses self-hosted, private deployment or managed deployment. The installer creates no provider credential automatically. The operator enters a secret reference in the server secret store, selects region and retention, and runs a connectivity test with synthetic content only. The feature flag remains off after installation.

### Phase 1 — Enterprise identity and context

A tenant owner configures organization, legal entity, departments, environments, roles, maker/reviewer/publisher separation, data classifications, sensitive fields, approved document types, master data, retention and allowed AI purposes. The gateway receives an allowlisted context pack containing IDs, labels, schemas, permissions and policy references. It does not receive a full tenant export.

### Phase 2 — Guided setup

A builder uses standard templates with synthetic examples. The system asks clarification questions for missing thresholds, roles, currencies, retention or approval rules. Answers remain a draft until saved. The compiler validates fields, relations, formulas, workflow steps and dependencies. The builder sees rationale, confidence, unresolved questions and compatibility diff.

### Phase 3 — Controlled operation

After publication, AI may explain compiler errors, suggest compatible schema changes, suggest Runtime V2 plans, suggest template bindings and extract OCR fields for human confirmation. Every request checks tenant, environment, release, actor, field policy and budget. AI reads the minimum context needed.

### Phase 4 — Context refinement

With explicit approval, the system may learn organization vocabulary and patterns from published metadata, approved master data, accepted draft changes and reviewed outcomes. This becomes versioned, tenant-scoped vocabulary and examples that are reviewable, deletable and separated by environment. No model is fine-tuned automatically.

### Phase 5 — Maturity controls

Tenants may later enable purpose-based routing, approved fallback profiles, cost budgets, anonymized evaluation sets, confidence thresholds and safety dashboards. More maturity adds review and observability. It never grants AI business authority.

### Progressive disclosure

Operators see installation status, provider routing, context sources, budgets, retention and evaluation controls. Builders see suggestions, questions, rationale and diffs. Reviewers see exact generated operations and policy results. Publishers use the normal release gate. Record users see only published behavior and approved assistance.

## Enterprise context contract

Every request carries tenant and environment, actor and field scope, application and release hash, source IDs and classifications, template and input hash, allowed capabilities, output schema and review requirement. The gateway signs or hashes this envelope, stores only redacted audit metadata and never accepts it from the client as an authorization claim.

