# EX05 · M1.14 · Outbox claim ownership

Draft for review based on 1c2949a. EX04 acceptance remains a prerequisite for integration. No schema or public contract change. No new permissions or connector activation.

Use the existing event ID, attempt count, processing status and lock timestamp when writing each outcome. Claim only work still due at the expected attempt. Ignore completion after a lease replacement and clear the lock on success. A database error persisting success propagates rather than becoming a delivery retry. This retains at-least-once semantics. Long-running handlers can still overlap after timeout. Clock synchronization, downstream idempotency and a dedicated ownership token or renewal protocol remain operational considerations.

Verification on Node 24 included 19 worker tests and three disposable PostgreSQL 16 cases with a stub email handler. A normal claim completed. Replacing the lock during delivery left the replacement untouched on both success and failure. No email, ERP or provider delivery. Revert independently if needed. Security and operations review pending, no release.
