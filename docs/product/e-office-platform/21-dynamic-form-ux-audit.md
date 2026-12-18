# Dynamic Form — UX/UI audit

**Status:** Audit in progress
**Date:** 2026-12-18
**Scope:** Document Type configuration, form builder, document design, DOCX mapping, preview and release flow

## Findings

### 1. Language coverage

The Dynamic Form route and builder components contain many hard-coded Vietnamese labels. The existing i18n catalogs have workspace and organization keys, but no complete dynamic-form namespace. English therefore falls back to Vietnamese or displays technical strings such as Published, Stable key, Computed order and Release.

Required correction:

- Add a dynamicForm namespace to both Vietnamese and English catalogs.
- Move labels, descriptions, validation messages, tab names, statuses and action feedback into the catalogs.
- Keep field keys and API enum values stable while translating display labels only.
- Add a browser test that switches locale and checks the whole configuration flow.

### 2. Configuration page density

The route combines document status, release status, auto-save state, save/compile actions, preview, technical dependencies and a three-pane builder. The user has to understand implementation terms before completing the basic form.

Required correction:

- Use a four-step structure in the visible flow.
  1. Design
  2. Validate
  3. Preview
  4. Release
- Keep technical dependency details collapsed by default.
- Move compile and preview status into one persistent status strip.
- Keep one primary action per step.

### 3. Builder navigation

Desktop uses component palette, canvas and properties simultaneously. Mobile switches panes, but the current labels are implementation-oriented and the selected field context can be lost when moving between panes.

Required correction:

- Keep the selected field name in the properties header.
- Add a visible back action from properties to the canvas on mobile.
- Use business labels first and technical key in a secondary line.
- Preserve selection when changing pane or opening a field dialog.

### 4. Field editing

General, validation and advanced settings are useful, but the current grouping mixes business wording with technical settings. Stable key, formula operations and raw patterns need help text.

Required correction:

- General contains display name, type and required.
- Validation contains length, range, options and format.
- Advanced contains technical key, read-only, sensitive and references.
- Explain that changing a stable key can affect saved data.
- Make sensitive and read-only controls visibly distinct.

### 5. Form preview

Preview is correct as a separate mode, but the distinction between sample data, saved draft and published form must remain visible. The preview action currently competes with save and compile.

Required correction:

- Add a clear Sample data only status.
- Show the draft version and environment beside the preview title.
- Put Check sample inside the preview surface.
- Never expose preview as a publish or submit action.

### 5A. Document design flow

Document design is a separate business step after form fields are stable. It includes template upload or selection, version and hash, anchor preview, field binding, signature and approval markers, and generated DOCX/PDF preview.

The journey is Document Type → Document design → Choose template → Upload or select version → Inspect anchors → Bind form fields → Place signature and approval markers → Preview DOCX/PDF → Save draft. A template change creates a new draft version and never mutates a published template.

### 5B. DOCX mapping flow

Mapping is a guided review step and must not be hidden inside a generic field-properties panel. The journey is Load published form schema → Load selected DOCX template version → Detect placeholders and anchors → Match fields by stable key → Review suggested mappings → Fix unresolved or ambiguous mappings → Preview a synthetic document → Save mapping draft → Compile and validate.

Mapping states are detected, mapped, ambiguous, unresolved, invalid and ready. Show source anchor, target field, conversion type, required status and sample value.

### 5C. Mapping errors and compatibility

- A removed field marks its mapping unresolved.
- A changed field type requires explicit conversion.
- A changed template hash requires remapping or an approved compatible migration.
- A duplicate anchor requires a user choice.
- A sensitive field requires explicit permitted target and masking review.
- A mapping compile failure leaves the previous saved draft unchanged.

### 6. Status and recovery

Auto-save, conflict, compile, preview and release statuses appear in separate locations. Conflict recovery exists, but the recovery action is easy to miss on a dense screen.

Required correction:

- One status strip with state, timestamp and recovery action.
- Use consistent states across Vietnamese and English.
- Keep unsaved changes visible while the user moves between panes.
- Add tests for reload, conflict, denied access, empty form, failed compile and failed preview.

## Proposed flow

## Conditional fields and flow rules

Conditions are split by responsibility. A field condition controls presentation and input validation. A workflow condition controls the pre-submit assignment plan. Neither condition is an authorization rule. Authorization remains server policy.

### Conditional field behavior

- A condition is a typed, bounded expression such as payment_method equals bank_transfer.
- Only earlier non-sensitive fields in the same form can be condition sources.
- The builder shows the dependency beside the field and rejects self-reference and cycles.
- When false, the field is hidden and its optional value is removed from the submitted payload.
- A hidden field is never treated as a required input. A mandatory field cannot depend on a condition that makes it unreachable.
- When true again, the user sees an empty field or a preserved draft value according to the explicit draft policy.
- The server evaluates the condition again during preview, save, compile and submit.

### Conditional validation

Conditional required, range, options and repeating-row rules are evaluated after visibility. The UI explains which condition activated an error. The API validates the complete typed payload, removes protected or hidden writes and rejects unknown condition paths.

### Conditional document mapping

A mapped placeholder can be conditional. The mapping screen shows the condition source and the result when false. A false optional mapping is omitted from the generated document. A false required mapping blocks compile unless a defined fallback or alternate anchor exists. A sensitive conditional mapping still requires field and document-target permission.

### Workflow conditions

Workflow conditions are configured in the Workflow and Condition step, separate from field properties and DOCX mapping. Runtime V2 supports ordered blocks, parallel steps and completion policies. A condition plan is evaluated against the locked form snapshot before submit and compiled into the supported linear plan. It does not create a generic graph, branch token, delegation or runtime reassignment. Unsupported branches are shown as a gap and block publish.

Flow: design form, define typed field conditions, validate sample paths, design document and mapping, configure the supported pre-submit condition plan, preview each path, compile, review the exact plan and publish.

### Conditional flow acceptance

- Test true, false, empty and type-mismatch paths.
- Test a condition changing after a user entered a value.
- Test hidden optional values are removed and hidden sensitive values never leak.
- Test mandatory conditional fields have a reachable path or an explicit fallback.
- Test mapping omission, fallback and required-anchor errors.
- Test unsupported workflow branches are rejected before publish.
- Test server results match browser preview and cannot be changed by client flags.

### Example: payment over 500 million and flight booking

The form declares typed fields such as amount, has_flight and flight_details. The condition plan is compiled from the locked form snapshot at submit time.

Block 1 — Initial review

- amount <= 500,000,000 goes to the normal finance approver.
- amount > 500,000,000 goes to CEO approval.

Block 2 — After required approvals

- has_flight = true creates a booking task for the authorized travel desk.
- has_flight = false creates no booking task.

Block 3 continues the existing payment process.

If both conditions are true, CEO approval remains a required gate. The booking task is created only after the configured approval policy completes. If the business explicitly permits booking preparation before approval, that is a separate ALL or ANY block decision and must be reviewed in the workflow plan. The system must not infer this ordering from the field condition.

The condition evaluator only returns a typed route plan. It does not call an airline, mutate ERP data or approve the payment. The travel task contains approved flight details and an explicit connector capability. The connector worker sends the request through the existing outbox and records an idempotency key, status, retry and reconciliation result. A failed or unknown booking result never marks payment approval as complete.

Changing amount or flight details after submission creates a stale or new draft according to the existing document policy. It cannot silently change the CEO route or create a second booking request. Preview must show both paths, the selected approver, the booking task decision and the side effects that remain disabled in preview.

Document Type → Configure → Form design → Form validation → Document design → DOCX mapping → Workflow and ERP mapping → Synthetic preview → Release readiness → Publish through the existing release gate.

The existing upload and document workflow remain unchanged until a release is explicitly published.

## Acceptance evidence

- Vietnamese and English browser runs.
- 360, 390, 430, 768, 1366, 1648 and 1920 pixel screenshots.
- Keyboard navigation across palette, canvas, properties, preview and release.
- Draft conflict and reload recovery.
- Compile errors, required fields, sensitive fields and computed fields.
- Template upload, version/hash, anchor detection and DOCX/PDF preview.
- Stable-key mapping, ambiguous anchors, unresolved mappings, type conversion and sensitive target review.
- Explicit workflow handoff and ERP mapping permission and error states.
- No horizontal overflow and no hidden primary actions.

## Wave 7 dependency

AI integration remains blocked until this baseline is accepted. AI suggestions must target the canonical Dynamic Form compiler and the same draft, preview, validation and release flow.
