# Signing flow

## Internal electronic signing

An authenticated internal user acts on an active `INTERNAL_ELECTRONIC_SIGN` task. The backend verifies tenant, participant, signer/field binding, method and order; it persists signer/task progress and outbox intent atomically. Artifact generation is asynchronous. A runtime-bound request reaches overall completion only when Runtime V2 completes.

## USB Token signing

The backend creates a tenant/user/signer/task-bound USB session and scoped agent token/manifest. The browser calls the Agent loopback service; the Agent selects the local certificate and invokes the hardware key without exposing PIN/private key. The signed result is uploaded, hash/size/certificate/field correlation is validated by the backend DSS boundary, stored bytes are read back and verified, and an immutable `document_versions` row is created. Finalization uses a serializable transaction and is retry/idempotency aware. Optional LT enrichment may fall back to the valid raw PAdES result; required enrichment fails closed.

## External signing

The runtime snapshots an external placeholder's name/email/organization, creates/binds an external signer and task, and uses the public token/OTP lifecycle. Public commands still validate request, signer, order and token state. Completion returns to the task-bound runtime; public status alone cannot complete the workflow.

## Agent and Gateway/DSS boundaries

The Windows Agent is workstation-local and owns USB certificate/private-key interaction. `agent/dss-bridge` supports agent PAdES operations. `backend/dss-validator` validates and optionally enriches server-side results. TSA, revocation and trust services are external network dependencies; credentials and document bytes must not enter logs. The backend remains authoritative for tenant/task/session binding and imported artifact metadata.

## Artifact and retry/outbox

Artifacts are immutable storage objects referenced by document versions and SHA-256 metadata. Business transactions enqueue deduplicated outbox events. The worker claims stale-safe rows, retries with exponential backoff up to five attempts, and marks permanent/exhausted failures. Handlers must tolerate at-least-once delivery.

## Failure modes

| Failure | Required behavior |
| --- | --- |
| Expired/wrong agent or public token | Reject without disclosing token material |
| Actor, tenant, task type or signer mismatch | Fail closed; do not mutate workflow |
| Source revision/order changed concurrently | Conflict; never import against stale source |
| Hash, size, field or certificate mismatch | Reject result and record sanitized failure code |
| Storage write/read-back verification fails | Do not promote version; clean orphan best-effort |
| Optional LT enrichment fails | Keep valid B-level result and record fallback metadata |
| Required LT enrichment/validation fails | No final import; retry/operator action according to class |
| Worker/network failure | Retain outbox event for bounded retry |
| Legacy signer status says complete but runtime is active | Do not finalize overall artifact/document |
