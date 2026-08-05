# Signing boundary rules

The current implementation is primarily in `signRequests/`, `public/` and the workflow handlers; this directory guide defines the boundary for signing changes.

- Internal electronic signing uses an authenticated internal participant and the signing method mandated by its Runtime V2 task.
- USB Token signing is a task-bound session: backend issues a scoped manifest/token, the Windows Agent performs local certificate/private-key work, and backend validates/imports the returned PAdES bytes.
- External signing uses the snapshotted external participant and public token/session lifecycle; it must remain bound to the external-sign runtime task.
- Artifact generation is asynchronous and storage-backed. Persist source/result hashes and immutable document versions; verify stored bytes before promoting a version.
- Create retryable delivery/artifact intent in `outbox_events` inside the business transaction. The worker performs network/storage-heavy delivery and records bounded retry state.
- Agent boundary: browser/backend never handles the USB PIN or private key. Gateway/DSS boundary: DSS validates or enriches PAdES; TSA/revocation/trust network calls are not workflow transactions.
- Never log PINs, bearer/agent/public tokens, private keys, raw document bytes, signed documents, or sensitive manifest/document content. Audit only necessary IDs, hashes, certificate metadata and sanitized error codes.
- Finalize the overall artifact/document only after Runtime V2 has genuinely completed. A signer row or sign-request projection reaching a legacy terminal status is insufficient for a runtime-bound request.
