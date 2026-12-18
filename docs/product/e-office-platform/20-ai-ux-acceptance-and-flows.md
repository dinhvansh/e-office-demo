# Wave 7 — AI UX/UI acceptance and usage flows

**Status:** Draft for product owner review  
**Related:** [ADR-08](19-ai-provider-adr.md), [AI engine](08-ai-engine.md), [Wave 5–6 architecture](execution/Wave5-6-architecture.md)

## Product surfaces

### AI setup

Visible to an authorized platform operator. It contains provider profiles, region and retention, purpose allowlist, budget and quota, synthetic connectivity test and evaluation status.

Each section needs loading, empty, configured, invalid, denied, testing, failed and success states. Secrets are masked references. The browser never receives provider keys.

### Enterprise context

Visible to a tenant owner or authorized AI operator. It contains organization and environment scope, data classifications, sensitive fields, approved sources, retention and deletion, and enabled AI purposes.

Every source shows owner, classification, version, expiry and revoke action.

### AI assistant

Visible to an authorized builder inside Application Studio.

- Choose a standard template.
- Enter a brief.
- Answer clarification questions.
- Review generated proposal, rationale, sources and unresolved questions.
- Apply selected operations to the current draft.

The primary action is Apply to draft. It is disabled when the proposal is stale, invalid, unauthorized or incomplete.

### Review and release

Visible to reviewer and publisher according to existing application roles. Show exact input and output hashes, template and provider profile, generated operations, compiler result, compatibility diff, source and policy references, and cost summary.

The existing maker, reviewer and publisher separation remains unchanged.

## Main usage flow

Operator enables an approved profile in staging, runs the synthetic connectivity test, configures tenant purpose and data policy, approves context sources, and opens Application Studio. The builder chooses a standard template, enters a brief, answers clarification questions, reviews the structured proposal, checks the deterministic compiler result, reviews the diff, applies selected operations and saves the draft. The reviewer checks the exact saved draft. The publisher releases through the existing flow.

## Failure flows

Provider failure performs one idempotent retry, then uses an approved compatible fallback if configured. Otherwise it shows a bounded error, preserves the draft and records redacted audit metadata.

Unsafe output is rejected before draft mutation. The UI shows an error code, affected path and repair hint while keeping the original draft unchanged.

Revoked or expired sources block new retrieval, mark previous proposals stale and require a new proposal with current sources.

## UX rules

- Show tenant, application, environment and release at every AI step.
- Show whether data is synthetic, metadata-only or approved real content.
- Use progressive disclosure for provider, policy and cost details.
- Show denied capabilities clearly.
- Explain confidence and required review.
- Preserve unsaved builder work when AI fails.
- Prevent duplicate requests with pending state and idempotency handling.
- Use keyboard-accessible dialogs, focus return, responsive layouts and the existing E-Office shell.
- Do not introduce a separate visual language or online editor.

## Acceptance matrix

| ID | Scenario | Expected result |
| --- | --- | --- |
| UX-AI-01 | Operator opens setup without permission | Denied state, no provider data request |
| UX-AI-02 | Synthetic provider test succeeds | Profile shows verified, no real tenant data sent |
| UX-AI-03 | Missing approval threshold | Assistant asks a question, no invented rule |
| UX-AI-04 | Unknown field type in proposal | Compiler rejects, draft unchanged |
| UX-AI-05 | Request for hidden salary field | Retrieval and provider call denied |
| UX-AI-06 | Proposal targets another tenant | Request rejected and audited |
| UX-AI-07 | Draft changes after generation | Apply disabled and stale proposal discarded |
| UX-AI-08 | Provider timeout | Bounded retry or approved fallback, no duplicate mutation |
| UX-AI-09 | Low-confidence OCR value | Human confirmation required |
| UX-AI-10 | Reviewer opens generated diff | Exact hashes, policy and compiler result visible |
| UX-AI-11 | Publisher attempts direct AI publish | Action unavailable and API denies it |
| UX-AI-12 | Source is revoked | New retrieval blocked and old proposal stale |
| UX-AI-13 | Mobile viewport | No horizontal overflow, focus and actions usable |
| UX-AI-14 | Reload during pending request | Draft unchanged and request safely resumable or cancellable |

## Evidence required for Wave 7 closure

- Screenshots for setup, context, assistant, proposal diff, denied, error and review states.
- Browser checks at 360, 390, 430, 768, 1366, 1648 and 1920 pixels.
- Keyboard checks for every dialog and approval action.
- Synthetic provider evaluation report.
- Authenticated tenant-isolation and negative-authorization tests.
- Prompt-injection, redaction, stale proposal, quota and retry tests.
- Human-review and existing publish-flow evidence.
- Cost, retention, deletion and provider-terms review.

## Explicit exclusions

Wave 7 excludes autonomous approval, signing, ERP delivery, arbitrary tool execution, unrestricted document chat, provider training with customer data and online document editing.
