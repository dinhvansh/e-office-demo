# Migration policy

1. Never edit, rename or reorder a migration that may have been applied. Correct it with a new forward migration.
2. Prefer additive evolution: nullable column/table/index first, dual-read/write only when required, verified backfill, then constraint and later cleanup.
3. Backfill before adding `NOT NULL`, uniqueness or restrictive foreign keys. Validate counts, nulls, duplicates and tenant ownership explicitly.
4. Ambiguous mapping must fail with an actionable diagnostic. Never guess a workflow step type, assignment, tenant, actor, signer or task binding.
5. Tenant-owned foreign keys must preserve isolation. Prefer composite `(id, tenant_id)` targets/constraints where practical; otherwise validate the tenant-scoped parent in the same transaction and index tenant predicates.
6. Provide a dry-run/rehearsal procedure, estimated lock/table-rewrite risk, batch strategy and restartability for backfills.
7. Rollback means a tested operational response: reversible DDL when safe, or forward-fix plus application rollback when data conversion is irreversible. Do not promise destructive down migrations.
8. Rehearse `prisma migrate deploy` against a sanitized production-like PostgreSQL database, including existing legacy/runtime rows and realistic volume. Capture duration, locks, query plan/index effects and invariant checks.
9. Deploy code/schema in a compatibility-safe order. Keep legacy reads only for an explicit transition window and remove them in a later migration after verification.
10. Migration review must include tenant isolation, Runtime V2 history, idempotency/deduplication, artifact/storage references, backups and post-deploy monitoring.
