# Admin workspace Dynamic Form toggle

## Behavior and scope

The document-type list exposes a Dynamic Form switch to users whose current
workspace role is `admin` or `super_admin`. `PUT /api/v1/dynamic-form-capabilities` authenticates
the user, authorizes against the database-loaded role, accepts only a boolean
`dynamic_forms`, and derives the tenant and actor from authenticated context.
The endpoint remains available while Dynamic Form is disabled.

A tenant-scoped boolean is stored in the existing `tenant_settings` row keyed
`dynamic_forms_enabled`. There is no schema migration. When no override exists,
`DYNAMIC_FORMS_ENABLED` is the default. Explicit false overrides an environment
value of true; explicit true can enable the Builder when that default is false.
The change and its Dynamic Form audit event are committed in one transaction.

The API gate and new/retry document-generation requests use the same effective
workspace value. DOCX, workflow condition and ERP flags remain separate. Existing
form definitions, published releases, instances and document artifacts are not
removed when the feature is disabled. Dynamic Form API operations are unavailable
until re-enabled. Upload-based document workflows are unchanged.

The outbox worker no longer uses the global Dynamic Form default to pause already
queued generation/cleanup work: workspace overrides may enable tenants while that
default is false, and queued work must finish when an Admin subsequently disables
the UI. The DOCX runtime flag still controls converter-dependent worker operations.

## UI and validation

The switch uses the existing Switch, Label and Button primitives on the document-
type page, with loading, pending, error and retry states. The state is not changed
optimistically; server confirmation and capability refresh drive the UI. Capability
queries refresh periodically so other workspace users observe the change.

Validation includes PostgreSQL-backed authenticated endpoint tests for anonymous
and member rejection, forged token-role rejection, strict body validation, tenant
isolation, durable state, audit recording, explicit-off precedence and API gating.
Browser tests cover Admin enable/disable, entry visibility, reload, failed writes,
non-Admin visibility and mobile layout. Evidence is in
`docs/ux/evidence/dynamic-form-admin-toggle-{desktop,mobile}.png`.
