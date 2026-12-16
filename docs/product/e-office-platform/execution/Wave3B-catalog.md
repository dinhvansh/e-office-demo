# Wave 3B · EX07 · M2.04 and M2.05

Base 0bdaf86. EX02, EX04 and EX06 precede this work. Scope is the authenticated requester catalog backed by the existing tenant's published document types. No general application marketplace, new environment model, roles or grants.

## Impact and acceptance

- Extend GET /form-instances/available-document-types with catalog=1. The existing default response remains form-only and dual-mode types. Catalog mode returns a minimal projection, including published upload-only types. Filter active types with existing tenant and user create policy, current release and publication status. No admin configuration or draft data in catalog mode.
- Keep the dynamic form flag, documents:create guard and POST /form-instances body unchanged. No automatic POST retries. Keep existing signing and document upload permissions, type lists and validation. A URL parameter is only a suggested selection from the destination's authorized list. Edit and replacement drafts retain their original context.
- No new writes, files, transaction boundaries, outbox, migrations, signing decisions, workflow runtime or ERP changes. Browser interactions use local search and filters over the allowed response. No secrets or search strings in URLs.
- Check mixed modes, other tenant, draft, retired and mismatched releases, stale permissions, loading, retry, repeated clicks, handoff and keyboard/mobile behavior. Verify frontend lint, types, existing picker tests and remote build/E2E gates.

## Review

- The catalog service test passed with CI compiler settings. It uses synthetic policy and database results. The existing unaided endpoint is retained for compatibility. Catalog mode uses one configuration query for the authorized IDs.
- Frontend lint and typecheck passed. All 22 focused Playwright cases passed, including a source contract and Chromium tests with intercepted APIs. Checked 360, 390, 430, 768, 1366, 1648 and 1920 widths. Evidence in docs/ux/evidence/w3b-catalog-{390,1366}.png. Checked open dropdowns, keyboard, permission revocation, mobile upload entry, edit flow and repeated clicks.
- One cold Next compilation exceeded the default navigation assertion. Both PDF paths passed twice and then in the full rerun. Updated three older test locators to match current wizard controls and assert actual keyboard reorder.
- No actual file delivery or signature. The client prevents rapid repeated submits within the current picker. Network ambiguity and duplicate submissions across separate tabs still require server-side idempotency. Exact SHA and remote gates in the PR.
