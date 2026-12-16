# Wave 3B · EX07 · K03

Base ba5c01a. Extend the employee records view for users with documents:create and Dynamic Forms enabled. The existing creator and tenant projection supplies ten rows per page, now with the lock version. List and Kanban share the same authorized page. Group by status or form type, with page counts explicitly distinguished from the result total. Cards open existing routes. Moving a card cannot advance a workflow.

Up to ten named views per tenant and user in this browser. Explicit saves include the applied search term, status filter and layout. No row cache, selection or field values persisted. Each load uses the current session and permissions. The device does not sync saved views.

Cancellation only applies to up to ten selected drafts on this page. Confirm the exact IDs and potential attachment cleanup. Each call uses the existing cancel route with draft_only and the displayed lock version. Both the read and conditional update enforce tenant, creator, draft status and version. Existing per-instance transaction, cleanup outbox and audit remain in effect. No automatic retries, batch approvals or signing. Network failures are reported as unconfirmed. One failure does not roll back other successful cancellations. Single-record cancellation remains compatible.

Check live PostgreSQL mixed owner, stale and pending cases and audit count. Chromium exercises saving, restoring, deleting, grouping, keyboard access, four viewport widths, explicit confirmation and partial failures. No deployment or migrations.

Viewport captures from run 49836941941 are stored under docs/ux/evidence/w3b-kanban-{390,768,1366,1920}.png. The separate PDF handoff check verifies focus, Enter, expansion, list visibility, width and Escape.
