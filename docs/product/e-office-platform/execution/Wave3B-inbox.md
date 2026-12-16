# Wave 3B · EX07 · M2.03 — Assigned task inbox

Base 74b8994, branch feat/w3b-task-inbox. EX02, EX04 and EX06 precede this work. Web users need to separate work awaiting their decision from history without losing filters when returning from detail.

## Impact map and acceptance

- GET /approvals/my-tasks accepts an optional view of active or history. Omitted or unrecognized values retain existing behavior. Filter after tenant and assignee visibility, before pagination and statistics. Exact status and other filters still intersect. The response envelope is unchanged.
- The browser uses server next_action and status together. Skipped and historical signers open detail only. Pending without a matching instruction does not offer an action. No extra role grants. Preserve the authenticated shell, module color, mobile cards, document type, sorting and paging.
- No writes, new principals, fields, migrations, template or runtime transitions, files, transactions, audit events or outbox effects. Preserve existing authorization checks for every destination. Client cache keys include tenant and user. No search text in URLs.
- Check service filtering, skipped and stale tasks, assigned versus foreign access, Chromium navigation, narrow layouts, keyboard, error recovery, lint, types and CI. Use synthetic records for screenshot evidence. Production integrations and other EX07 screens are outside this change.

## Review

Service tests passed 10/10 with the CI ES2022,DOM compiler libraries. Frontend lint and typecheck passed. Four Chromium inbox/recovery cases passed against the local Next app with intercepted API data. The workspace shortcut test passed separately after the initial cold compilation timed out. No timeout was relaxed. Checked keyboard tabs, dropdown bounds, history return and seven widths from 360 to 1920. Evidence in docs/ux/evidence/w3b-inbox-{390,1366}.png. Browser tests exercise navigation to detail, not a signature or approval transaction. See the PR for the exact head, builds and Docker run.
