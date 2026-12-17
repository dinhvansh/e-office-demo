# EX09 M4.04 Webhook delivery history

Base 7790c6e. Authenticated webhooks.read remains tenant-scoped. GET /webhooks/:id/logs returns delivery identifiers, event, timing, outcome and allowlisted error codes. Compatibility fields contain fixed redaction markers. Legacy rows are filtered at read time and remain untouched. Subscription errors are generic.

New attempts store metadata only. No changes to signed messages, destination checks, replay keys, retries, schema, tenant boundaries, or outbox transactions. Existing response size limit remains enforced. Reversion cannot recover discarded content.

Verify with the webhook delivery and URL suites plus PostgreSQL tenant isolation, legacy redaction and duplicate-attempt rejection in CI. No production webhook or ERP traffic. Endpoint administration and UI copy are outside this slice.
